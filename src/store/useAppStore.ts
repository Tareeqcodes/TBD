import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  XP,
  COMBO,
  mean,
  isCleanRep,
  levelFromXp,
  streakMultiplier,
} from '../lib/gamification';
import { BADGE_RULES, type BadgeId } from '../lib/badges';
import { coachTipFor } from '../lib/coaching';

// --- Domain types --------------------------------------------------------

export type DrillMode = 'speed_round' | 'sentence_completion';
export type Track = 'fluent' | 'anxiety';
export type Focus = 'everyday' | 'work' | 'travel';
export type SessionLength = 'quick' | 'standard';

export interface StreakState {
  current: number;
  longest: number;
  lastActiveDate: string | null; // ISO date (YYYY-MM-DD)
}

export interface Rep {
  id: string;
  mode: DrillMode;
  promptText: string;
  audioUri: string | null;
  transcript: string | null;
  feedback: unknown | null;
  createdAt: string;
}

export type PersonalBest = 'reflex' | 'fluency' | 'combo';

// One entry per completed rep — the raw material for adaptive coaching.
export interface RepLogEntry {
  id: string;
  createdAt: string;
  mode: DrillMode;
  category: string;
  promptText: string;
  score: number | null;
  reflexMs: number | null;
  hesitation: 'low' | 'medium' | 'high' | null;
  fillerCount: number;
  fillerWords: string[];
  audioUri: string | null;
  // Naturalness (primary signal) — for recurring-phrasing pattern detection
  naturalness: 'natural' | 'a_little_off' | 'unnatural' | null;
  naturalnessIssueCount: number;
}

export interface RepInput {
  score: number | null;
  reflexMs: number | null;
  fillerCount: number | null;
  hesitation?: 'low' | 'medium' | 'high' | null;
  fillerWords?: string[];
  mode?: DrillMode;
  category?: string;
  promptText?: string;
  audioUri?: string | null;
  naturalness?: 'natural' | 'a_little_off' | 'unnatural' | null;
  naturalnessIssueCount?: number;
}

export interface RepOutcome {
  xpGained: number;
  totalXp: number;
  level: number;
  combo: number;
  comboBroken: boolean;
  newBests: PersonalBest[];
  newBadges: BadgeId[];
}

export interface SessionOutcome {
  sessionXp: number;
  newBadges: BadgeId[];
  isComeback: boolean;
  isStreakBest: boolean;
}

// The gamification fields backed up to the cloud as one JSON blob.
export interface GamificationSnapshot {
  xp: number;
  badges: BadgeId[];
  bestFluencyScore: number | null;
  bestCombo: number;
  quickReps: number;
  cleanFillerStreak: number;
  reflexHistory: number[];
  totalReps: number;
}

// --- Store ---------------------------------------------------------------

interface AppState {
  // Identity (no login — userId is a silent anonymous session id)
  hasCompletedOnboarding: boolean;
  track: Track | null;
  focus: Focus | null;
  isSignedIn: boolean;
  userId: string | null;

  isSubscribed: boolean;
  repsToday: number;
  repsTodayDate: string | null;

  countdownSeconds: number;
  ttsEnabled: boolean;
  dailyReminderTime: string | null;

  // Claude-generated morning warm-up prompts, cached per day.
  dailyPrompts: { date: string; prompts: string[] } | null;

  // Progress (persisted + cloud-synced)
  streak: StreakState;
  bestReflexMs: number | null;
  scoreHistory: number[];
  reflexHistory: number[];
  activeDays: string[];

  // Gamification (persisted + cloud-synced)
  xp: number;
  bestFluencyScore: number | null;
  bestCombo: number;
  badges: BadgeId[];
  quickReps: number; // reps under the Quick Draw reflex threshold
  cleanFillerStreak: number; // consecutive zero-filler reps
  totalReps: number; // all-time completed reps
  lastRecapSeenDays: number; // activeDays.length when the last recap was viewed

  // Adaptive coaching (Phase 3) — per-rep log + micro-coaching cooldown
  repLog: RepLogEntry[];
  lastTipShownReps: number;

  // Transient session buffer (not persisted)
  combo: number;
  sessionXp: number;
  sessionScores: number[];
  sessionReflexes: number[];
  sessionNaturalness: ('natural' | 'a_little_off' | 'unnatural')[];
  sessionIssues: number;

  demoRep: Rep | null;

  // --- actions ---
  setTrack: (track: Track) => void;
  setFocus: (focus: Focus) => void;
  setSignedIn: (value: boolean) => void;
  setUserId: (id: string | null) => void;
  hydrateProgress: (p: {
    streak: StreakState;
    bestReflexMs: number | null;
    scoreHistory: number[];
    activeDays: string[];
    gamification: GamificationSnapshot;
  }) => void;
  completeOnboarding: () => void;
  setSubscribed: (value: boolean) => void;
  setCountdownSeconds: (seconds: number) => void;
  toggleTts: () => void;
  setDailyReminderTime: (time: string | null) => void;
  setDailyPrompts: (date: string, prompts: string[]) => void;
  setDemoRep: (rep: Rep | null) => void;

  /** Reset per-session state at the start of a drill session. */
  startSession: () => void;
  /** Process a completed rep: XP, combo, bests, badges. Returns what changed. */
  completeRep: (input: RepInput) => RepOutcome;
  /** Apply daily streak math + session badges once a session finishes. */
  registerSessionCompleted: () => SessionOutcome;
  /** Mark the current recap as viewed (resets the 7-day recap cadence). */
  markRecapSeen: () => void;
  /** Return a rare micro-coaching tip (cooldown-gated), or null. */
  consumeCoachTip: () => string | null;

  resetOnboarding: () => void; // dev helper
}

const FREE_REPS_PER_DAY = 5;
const HISTORY_CAP = 30;

const initialStreak: StreakState = { current: 0, longest: 0, lastActiveDate: null };

const todayISO = () => new Date().toISOString().slice(0, 10);
const yesterdayISO = () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hasCompletedOnboarding: false,
      track: null,
      focus: null,
      isSignedIn: false,
      userId: null,

      isSubscribed: false,
      repsToday: 0,
      repsTodayDate: null,

      countdownSeconds: 3,
      ttsEnabled: false,
      dailyReminderTime: null,
      dailyPrompts: null,

      streak: initialStreak,
      bestReflexMs: null,
      scoreHistory: [],
      reflexHistory: [],
      activeDays: [],

      xp: 0,
      bestFluencyScore: null,
      bestCombo: 0,
      badges: [],
      quickReps: 0,
      cleanFillerStreak: 0,
      totalReps: 0,
      lastRecapSeenDays: 0,

      repLog: [],
      lastTipShownReps: 0,

      combo: 0,
      sessionXp: 0,
      sessionScores: [],
      sessionReflexes: [],
      sessionNaturalness: [],
      sessionIssues: 0,

      demoRep: null,

      setTrack: (track) => set({ track }),
      setFocus: (focus) => set({ focus }),
      setSignedIn: (value) => set({ isSignedIn: value }),
      setUserId: (id) => set({ userId: id }),
      hydrateProgress: (p) =>
        set({
          streak: p.streak,
          bestReflexMs: p.bestReflexMs,
          scoreHistory: p.scoreHistory,
          activeDays: p.activeDays,
          xp: p.gamification.xp,
          badges: p.gamification.badges,
          bestFluencyScore: p.gamification.bestFluencyScore,
          bestCombo: p.gamification.bestCombo,
          quickReps: p.gamification.quickReps,
          cleanFillerStreak: p.gamification.cleanFillerStreak,
          reflexHistory: p.gamification.reflexHistory,
          totalReps: p.gamification.totalReps,
        }),
      completeOnboarding: () => set({ hasCompletedOnboarding: true }),
      setSubscribed: (value) => set({ isSubscribed: value }),
      setCountdownSeconds: (seconds) =>
        set({ countdownSeconds: Math.min(5, Math.max(2, seconds)) }),
      toggleTts: () => set((s) => ({ ttsEnabled: !s.ttsEnabled })),
      setDailyReminderTime: (time) => set({ dailyReminderTime: time }),
      setDailyPrompts: (date, prompts) => set({ dailyPrompts: { date, prompts } }),
      setDemoRep: (rep) => set({ demoRep: rep }),

      startSession: () =>
        set({
          sessionScores: [],
          sessionReflexes: [],
          sessionNaturalness: [],
          sessionIssues: 0,
          combo: 0,
          sessionXp: 0,
        }),

      completeRep: (input) => {
        const { score, reflexMs, fillerCount } = input;
        const s = get();
        const avgScore = mean(s.scoreHistory);
        const avgReflex = mean(s.reflexHistory);

        // Combo (within-session momentum)
        const clean = isCleanRep(reflexMs, fillerCount);
        const combo = clean ? s.combo + 1 : 0;
        const comboBroken = !clean && s.combo > 0;

        // XP — scaled by IMPROVEMENT vs your own averages, not flat participation
        let xp: number = XP.base;
        if (reflexMs != null && avgReflex != null && reflexMs < avgReflex) xp += XP.reflexBonus;
        if (score != null && avgScore != null && score > avgScore) xp += XP.fluencyBonus;
        if ((fillerCount ?? 0) === 0) xp += XP.smoothnessBonus;
        xp = Math.round(xp * streakMultiplier(s.streak.current));
        if (combo >= COMBO.threshold) xp += XP.comboBonus;
        const totalXp = s.xp + xp;

        // Personal bests
        const newBestReflex =
          reflexMs != null && (s.bestReflexMs == null || reflexMs < s.bestReflexMs);
        const newBestFluency =
          score != null && (s.bestFluencyScore == null || score > s.bestFluencyScore);
        const newBestCombo = combo > s.bestCombo && combo >= COMBO.threshold;
        const newBests: PersonalBest[] = [];
        if (newBestReflex) newBests.push('reflex');
        if (newBestFluency) newBests.push('fluency');
        if (newBestCombo) newBests.push('combo');

        // Badge counters + awards
        const quickReps =
          s.quickReps + (reflexMs != null && reflexMs < BADGE_RULES.quickDrawReflexMs ? 1 : 0);
        const cleanFillerStreak = (fillerCount ?? 0) === 0 ? s.cleanFillerStreak + 1 : 0;
        const earned = new Set(s.badges);
        const newBadges: BadgeId[] = [];
        if (quickReps >= BADGE_RULES.quickDrawCount && !earned.has('quick_draw'))
          newBadges.push('quick_draw');
        if (cleanFillerStreak >= BADGE_RULES.cleanTalkerStreak && !earned.has('clean_talker'))
          newBadges.push('clean_talker');

        // Append to the per-rep log (capped) — fuel for adaptive coaching.
        const entry: RepLogEntry = {
          id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
          createdAt: new Date().toISOString(),
          mode: input.mode ?? 'speed_round',
          category: input.category ?? 'unknown',
          promptText: input.promptText ?? '',
          score,
          reflexMs,
          hesitation: input.hesitation ?? null,
          fillerCount: fillerCount ?? 0,
          fillerWords: input.fillerWords ?? [],
          audioUri: input.audioUri ?? null,
          naturalness: input.naturalness ?? null,
          naturalnessIssueCount: input.naturalnessIssueCount ?? 0,
        };

        set({
          repLog: [...s.repLog, entry].slice(-50),
          xp: totalXp,
          combo,
          sessionXp: s.sessionXp + xp,
          totalReps: s.totalReps + 1,
          bestReflexMs: newBestReflex ? reflexMs : s.bestReflexMs,
          bestFluencyScore: newBestFluency ? score : s.bestFluencyScore,
          bestCombo: Math.max(s.bestCombo, combo),
          quickReps,
          cleanFillerStreak,
          badges: newBadges.length ? [...s.badges, ...newBadges] : s.badges,
          scoreHistory:
            score != null ? [...s.scoreHistory, score].slice(-HISTORY_CAP) : s.scoreHistory,
          reflexHistory:
            reflexMs != null ? [...s.reflexHistory, reflexMs].slice(-HISTORY_CAP) : s.reflexHistory,
          sessionScores: score != null ? [...s.sessionScores, score] : s.sessionScores,
          sessionReflexes: reflexMs != null ? [...s.sessionReflexes, reflexMs] : s.sessionReflexes,
          sessionNaturalness: input.naturalness
            ? [...s.sessionNaturalness, input.naturalness]
            : s.sessionNaturalness,
          sessionIssues: s.sessionIssues + (input.naturalnessIssueCount ?? 0),
        });

        return {
          xpGained: xp,
          totalXp,
          level: levelFromXp(totalXp),
          combo,
          comboBroken,
          newBests,
          newBadges,
        };
      },

      registerSessionCompleted: () => {
        const today = todayISO();
        const s = get();
        const sessionXp = s.sessionXp;
        const nextActiveDays = s.activeDays.includes(today)
          ? s.activeDays
          : [...s.activeDays, today].slice(-400);

        if (s.streak.lastActiveDate === today) {
          set({ activeDays: nextActiveDays }); // already counted today
          return { sessionXp, newBadges: [], isComeback: false, isStreakBest: false };
        }

        const wasBroken =
          s.streak.lastActiveDate != null && s.streak.lastActiveDate !== yesterdayISO();
        const current = s.streak.lastActiveDate === yesterdayISO() ? s.streak.current + 1 : 1;
        const isStreakBest = current > s.streak.longest;
        const longest = Math.max(s.streak.longest, current);

        const earned = new Set(s.badges);
        const newBadges: BadgeId[] = [];
        if (current >= BADGE_RULES.marathonDays && !earned.has('marathoner'))
          newBadges.push('marathoner');
        if (wasBroken && !earned.has('comeback')) newBadges.push('comeback');

        set({
          streak: { current, longest, lastActiveDate: today },
          activeDays: nextActiveDays,
          badges: newBadges.length ? [...s.badges, ...newBadges] : s.badges,
        });
        return { sessionXp, newBadges, isComeback: wasBroken, isStreakBest };
      },

      markRecapSeen: () => set((s) => ({ lastRecapSeenDays: s.activeDays.length })),

      consumeCoachTip: () => {
        const s = get();
        // Rare by design — at least 5 reps between tips.
        if (s.totalReps - s.lastTipShownReps < 5) return null;
        const tip = coachTipFor(s.repLog);
        if (!tip) return null;
        set({ lastTipShownReps: s.totalReps });
        return tip;
      },

      resetOnboarding: () =>
        set({
          hasCompletedOnboarding: false,
          track: null,
          focus: null,
          isSignedIn: false,
          demoRep: null,
        }),
    }),
    {
      name: 'tbd-app-store',
      storage: createJSONStorage(() => AsyncStorage),
      // Persist progress/settings/onboarding — not the transient session buffer.
      partialize: (s) => ({
        hasCompletedOnboarding: s.hasCompletedOnboarding,
        track: s.track,
        focus: s.focus,
        isSignedIn: s.isSignedIn,
        userId: s.userId,
        isSubscribed: s.isSubscribed,
        repsToday: s.repsToday,
        repsTodayDate: s.repsTodayDate,
        countdownSeconds: s.countdownSeconds,
        ttsEnabled: s.ttsEnabled,
        dailyReminderTime: s.dailyReminderTime,
        dailyPrompts: s.dailyPrompts,
        streak: s.streak,
        bestReflexMs: s.bestReflexMs,
        scoreHistory: s.scoreHistory,
        reflexHistory: s.reflexHistory,
        activeDays: s.activeDays,
        xp: s.xp,
        bestFluencyScore: s.bestFluencyScore,
        bestCombo: s.bestCombo,
        badges: s.badges,
        quickReps: s.quickReps,
        cleanFillerStreak: s.cleanFillerStreak,
        totalReps: s.totalReps,
        lastRecapSeenDays: s.lastRecapSeenDays,
        repLog: s.repLog,
        lastTipShownReps: s.lastTipShownReps,
      }),
    }
  )
);

export { FREE_REPS_PER_DAY };
