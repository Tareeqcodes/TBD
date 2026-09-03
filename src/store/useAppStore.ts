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
import {
  applyRepToPhrasings,
  type PhrasingMemory,
  type RepIssue,
  type RepPhrasingChange,
  type SessionPhrasingChange,
} from '../lib/phrasingMemory';

// --- Domain types --------------------------------------------------------

export type DrillMode = 'speed_round' | 'sentence_completion';
// The language the user is practising (NOT the app's UI language — chrome stays
// English). Threaded into every prompt/transcription/grading call.
export type Language = 'en' | 'es';
export type Track = 'fluent' | 'anxiety';
export type Focus = 'everyday' | 'work' | 'travel';
export type SessionLength = 'quick' | 'standard';
// UI appearance: follow the OS ('system') or force a scheme.
export type ThemePreference = 'system' | 'light' | 'dark';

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
  // Feature 1 — whether the Stuck Helper hint fired (user froze). Lets coaching
  // later detect users who consistently freeze. Optional on old persisted reps.
  usedHint?: boolean;
  // True when this rep was part of the Morning Warm-up ritual (drives Home's
  // today's-warm-up progress, counted from the log rather than a separate field).
  ritual?: boolean;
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
  usedHint?: boolean;
  ritual?: boolean;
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

// A celebration-worthy moment reached this session. Naturalness (improvement)
// outranks streak (attendance) when both fire.
export type Milestone = { kind: 'naturalness' | 'streak'; value: number };

// Consecutive zero-issue reps that earn a naturalness celebration.
export const NATURALNESS_MILESTONES = [3, 5, 10, 20];
// Streak lengths (days) that earn a streak celebration.
export const STREAK_MILESTONES = [3, 7, 14, 30];

export interface SessionOutcome {
  sessionXp: number;
  newBadges: BadgeId[];
  isComeback: boolean;
  isStreakBest: boolean;
  milestone: Milestone | null;
}

// Gamification fields SHARED across languages (one JSON blob in the cloud).
export interface GamificationSnapshot {
  xp: number;
  badges: BadgeId[];
  quickReps: number;
  cleanFillerStreak: number;
  totalReps: number;
}

// Per-language skill progress. `repLog` and `dailyPrompts` are local-only
// (not cloud-synced); the numeric histories/bests ARE backed up per language.
export interface LangProgress {
  scoreHistory: number[];
  reflexHistory: number[];
  bestReflexMs: number | null;
  bestFluencyScore: number | null;
  bestCombo: number;
  repLog: RepLogEntry[];
  dailyPrompts: { date: string; prompts: string[] } | null;
}

// The cloud-synced subset of a language's progress (no local-only fields).
export type LangProgressSnapshot = Omit<LangProgress, 'repLog' | 'dailyPrompts'>;

export const emptyLangProgress = (): LangProgress => ({
  scoreHistory: [],
  reflexHistory: [],
  bestReflexMs: null,
  bestFluencyScore: null,
  bestCombo: 0,
  repLog: [],
  dailyPrompts: null,
});

// --- Store ---------------------------------------------------------------

interface AppState {
  // Identity (no login — userId is a silent anonymous session id)
  hasCompletedOnboarding: boolean;
  track: Track | null;
  focus: Focus | null;
  isSignedIn: boolean;
  userId: string | null;

  // Practice language (target language the user wants to sound natural in).
  activeLanguage: Language;
  languages: Language[]; // which language courses are enabled

  isSubscribed: boolean;

  countdownSeconds: number;
  // Remembered drill length for Home's one-tap drills (Quick 3 / Standard 5).
  preferredDrillLength: SessionLength;
  ttsEnabled: boolean;
  dailyReminderTime: string | null;
  themePreference: ThemePreference;
  // Feature 2 — Hands-free / Call mode: prompts read aloud, screen optional.
  handsFreeModeEnabled: boolean;

  // Progress — SHARED across languages (one habit, persisted + cloud-synced)
  streak: StreakState;
  activeDays: string[];

  // Gamification — SHARED across languages (persisted + cloud-synced)
  xp: number;
  badges: BadgeId[];
  quickReps: number; // reps under the Quick Draw reflex threshold
  cleanFillerStreak: number; // consecutive zero-filler reps
  cleanNaturalnessStreak: number; // consecutive reps with zero naturalness issues
  totalReps: number; // all-time completed reps
  lastRecapSeenDays: number; // activeDays.length when the last recap was viewed

  // Per-language skill progress: bests, histories, repLog, daily prompts cache.
  byLang: Record<Language, LangProgress>;

  // Local phrasing memory — a persisted tally of unnatural phrases (Phase 2),
  // shared across languages, capped at 100. No cloud sync.
  phrasings: PhrasingMemory[];

  // Adaptive coaching — micro-coaching cooldown (shared)
  lastTipShownReps: number;

  // Transient session buffer (not persisted)
  combo: number;
  sessionXp: number;
  sessionScores: number[];
  sessionReflexes: number[];
  sessionNaturalness: ('natural' | 'a_little_off' | 'unnatural')[];
  sessionIssues: number;
  // Highest naturalness milestone (consecutive clean reps) reached this session.
  sessionCleanNatMilestone: number | null;
  // Phrasing changes accumulated across the current session (for the summary).
  sessionPhrasingChanges: SessionPhrasingChange[];

  demoRep: Rep | null;

  // --- actions ---
  setTrack: (track: Track) => void;
  setFocus: (focus: Focus) => void;
  setActiveLanguage: (language: Language) => void;
  setLanguages: (languages: Language[]) => void;
  setSignedIn: (value: boolean) => void;
  setUserId: (id: string | null) => void;
  hydrateProgress: (p: {
    streak: StreakState;
    activeDays: string[];
    gamification: GamificationSnapshot;
    byLang: Record<Language, LangProgressSnapshot>;
  }) => void;
  completeOnboarding: () => void;
  setSubscribed: (value: boolean) => void;
  setCountdownSeconds: (seconds: number) => void;
  setPreferredDrillLength: (length: SessionLength) => void;
  toggleTts: () => void;
  setDailyReminderTime: (time: string | null) => void;
  setThemePreference: (preference: ThemePreference) => void;
  setHandsFreeMode: (value: boolean) => void;
  setDailyPrompts: (date: string, prompts: string[]) => void;
  setDemoRep: (rep: Rep | null) => void;

  /** Reset per-session state at the start of a drill session. */
  startSession: () => void;
  /** Process a completed rep: XP, combo, bests, badges. Returns what changed. */
  completeRep: (input: RepInput) => RepOutcome;
  /** Fold a rep's naturalness issues into the local phrasing memory. */
  recordRepPhrasings: (issues: RepIssue[]) => RepPhrasingChange;
  /** Apply daily streak math + session badges once a session finishes. */
  registerSessionCompleted: () => SessionOutcome;
  /** Mark the current recap as viewed (resets the 7-day recap cadence). */
  markRecapSeen: () => void;
  /** Return a rare micro-coaching tip (cooldown-gated), or null. */
  consumeCoachTip: () => string | null;

  resetOnboarding: () => void; // dev helper
  /** Wipe ALL local data back to a fresh-install state (for "Delete my data"). */
  deleteAllData: () => void;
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

      activeLanguage: 'en',
      languages: ['en'],

      isSubscribed: false,

      countdownSeconds: 3,
      preferredDrillLength: 'quick',
      ttsEnabled: false,
      dailyReminderTime: null,
      themePreference: 'system',
      handsFreeModeEnabled: false,

      streak: initialStreak,
      activeDays: [],

      xp: 0,
      badges: [],
      quickReps: 0,
      cleanFillerStreak: 0,
      cleanNaturalnessStreak: 0,
      totalReps: 0,
      lastRecapSeenDays: 0,

      byLang: { en: emptyLangProgress(), es: emptyLangProgress() },
      lastTipShownReps: 0,
      phrasings: [],

      combo: 0,
      sessionXp: 0,
      sessionScores: [],
      sessionReflexes: [],
      sessionNaturalness: [],
      sessionIssues: 0,
      sessionCleanNatMilestone: null,
      sessionPhrasingChanges: [],

      demoRep: null,

      setTrack: (track) => set({ track }),
      setFocus: (focus) => set({ focus }),
      setActiveLanguage: (language) => set({ activeLanguage: language }),
      setLanguages: (languages) =>
        set((s) => ({
          languages: languages.length ? languages : ['en'],
          // Keep the active language valid if it was just removed.
          activeLanguage: languages.includes(s.activeLanguage)
            ? s.activeLanguage
            : (languages[0] ?? 'en'),
        })),
      setSignedIn: (value) => set({ isSignedIn: value }),
      setUserId: (id) => set({ userId: id }),
      hydrateProgress: (p) =>
        set((s) => {
          // Merge cloud per-language numbers in, preserving local-only fields
          // (repLog, dailyPrompts cache) that aren't backed up.
          const byLang = { ...s.byLang } as Record<Language, LangProgress>;
          (Object.keys(p.byLang) as Language[]).forEach((lng) => {
            const local = s.byLang[lng] ?? emptyLangProgress();
            byLang[lng] = { ...local, ...p.byLang[lng] };
          });
          return {
            streak: p.streak,
            activeDays: p.activeDays,
            xp: p.gamification.xp,
            badges: p.gamification.badges,
            quickReps: p.gamification.quickReps,
            cleanFillerStreak: p.gamification.cleanFillerStreak,
            totalReps: p.gamification.totalReps,
            byLang,
          };
        }),
      completeOnboarding: () => set({ hasCompletedOnboarding: true }),
      setSubscribed: (value) => set({ isSubscribed: value }),
      setCountdownSeconds: (seconds) =>
        set({ countdownSeconds: Math.min(5, Math.max(2, seconds)) }),
      setPreferredDrillLength: (length) => set({ preferredDrillLength: length }),
      toggleTts: () => set((s) => ({ ttsEnabled: !s.ttsEnabled })),
      setDailyReminderTime: (time) => set({ dailyReminderTime: time }),
      setThemePreference: (preference) => set({ themePreference: preference }),
      setHandsFreeMode: (value) => set({ handsFreeModeEnabled: value }),
      setDailyPrompts: (date, prompts) =>
        set((s) => ({
          byLang: {
            ...s.byLang,
            [s.activeLanguage]: {
              ...(s.byLang[s.activeLanguage] ?? emptyLangProgress()),
              dailyPrompts: { date, prompts },
            },
          },
        })),
      setDemoRep: (rep) => set({ demoRep: rep }),

      startSession: () =>
        set({
          sessionScores: [],
          sessionReflexes: [],
          sessionNaturalness: [],
          sessionIssues: 0,
          sessionCleanNatMilestone: null,
          sessionPhrasingChanges: [],
          combo: 0,
          sessionXp: 0,
        }),

      recordRepPhrasings: (issues) => {
        const now = new Date().toISOString();
        const s = get();
        const { next, change } = applyRepToPhrasings(s.phrasings, issues, now);
        const sessionPhrasingChanges: SessionPhrasingChange[] = [
          ...s.sessionPhrasingChanges,
          ...change.seenAgain.map((x) => ({ said: x.said, kind: 'seen' as const, count: x.count })),
          ...change.fixed.map((x) => ({ said: x.said, kind: 'fixed' as const, count: 0 })),
        ];
        set({ phrasings: next, sessionPhrasingChanges });
        return change;
      },

      completeRep: (input) => {
        const { score, reflexMs, fillerCount } = input;
        const s = get();
        const lp = s.byLang[s.activeLanguage] ?? emptyLangProgress();
        const avgScore = mean(lp.scoreHistory);
        const avgReflex = mean(lp.reflexHistory);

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

        // Personal bests (per-language)
        const newBestReflex =
          reflexMs != null && (lp.bestReflexMs == null || reflexMs < lp.bestReflexMs);
        const newBestFluency =
          score != null && (lp.bestFluencyScore == null || score > lp.bestFluencyScore);
        const newBestCombo = combo > lp.bestCombo && combo >= COMBO.threshold;
        const newBests: PersonalBest[] = [];
        if (newBestReflex) newBests.push('reflex');
        if (newBestFluency) newBests.push('fluency');
        if (newBestCombo) newBests.push('combo');

        // Badge counters + awards
        const quickReps =
          s.quickReps + (reflexMs != null && reflexMs < BADGE_RULES.quickDrawReflexMs ? 1 : 0);
        const cleanFillerStreak = (fillerCount ?? 0) === 0 ? s.cleanFillerStreak + 1 : 0;
        // Consecutive reps the coach flagged with zero naturalness issues. A rep
        // without a naturalness read (null) breaks the run rather than counting.
        const cleanNat =
          input.naturalness != null && (input.naturalnessIssueCount ?? 0) === 0
            ? s.cleanNaturalnessStreak + 1
            : 0;
        const sessionCleanNatMilestone = NATURALNESS_MILESTONES.includes(cleanNat)
          ? cleanNat
          : s.sessionCleanNatMilestone;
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
          usedHint: input.usedHint ?? false,
          ritual: input.ritual ?? false,
        };

        // Per-language slice for the active language.
        const nextLang: LangProgress = {
          ...lp,
          repLog: [...lp.repLog, entry].slice(-50),
          bestReflexMs: newBestReflex ? reflexMs : lp.bestReflexMs,
          bestFluencyScore: newBestFluency ? score : lp.bestFluencyScore,
          bestCombo: Math.max(lp.bestCombo, combo),
          scoreHistory:
            score != null ? [...lp.scoreHistory, score].slice(-HISTORY_CAP) : lp.scoreHistory,
          reflexHistory:
            reflexMs != null ? [...lp.reflexHistory, reflexMs].slice(-HISTORY_CAP) : lp.reflexHistory,
        };

        set({
          byLang: { ...s.byLang, [s.activeLanguage]: nextLang },
          xp: totalXp,
          combo,
          sessionXp: s.sessionXp + xp,
          totalReps: s.totalReps + 1,
          quickReps,
          cleanFillerStreak,
          cleanNaturalnessStreak: cleanNat,
          sessionCleanNatMilestone,
          badges: newBadges.length ? [...s.badges, ...newBadges] : s.badges,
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

        // Naturalness milestone is independent of the daily streak, so it can
        // still fire on a second session the same day. Improvement > attendance.
        const naturalnessMilestone: Milestone | null =
          s.sessionCleanNatMilestone != null
            ? { kind: 'naturalness', value: s.sessionCleanNatMilestone }
            : null;

        if (s.streak.lastActiveDate === today) {
          set({ activeDays: nextActiveDays, sessionCleanNatMilestone: null }); // already counted today
          return {
            sessionXp,
            newBadges: [],
            isComeback: false,
            isStreakBest: false,
            milestone: naturalnessMilestone,
          };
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

        const streakMilestone: Milestone | null = STREAK_MILESTONES.includes(current)
          ? { kind: 'streak', value: current }
          : null;

        set({
          streak: { current, longest, lastActiveDate: today },
          activeDays: nextActiveDays,
          badges: newBadges.length ? [...s.badges, ...newBadges] : s.badges,
          sessionCleanNatMilestone: null,
        });
        return {
          sessionXp,
          newBadges,
          isComeback: wasBroken,
          isStreakBest,
          milestone: naturalnessMilestone ?? streakMilestone,
        };
      },

      markRecapSeen: () => set((s) => ({ lastRecapSeenDays: s.activeDays.length })),

      consumeCoachTip: () => {
        const s = get();
        // Rare by design — at least 5 reps between tips.
        if (s.totalReps - s.lastTipShownReps < 5) return null;
        const tip = coachTipFor((s.byLang[s.activeLanguage] ?? emptyLangProgress()).repLog);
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

      // Full wipe → fresh-install state. Local half of "Delete my data" (the
      // cloud docs, recordings, and session are cleared by the caller).
      deleteAllData: () =>
        set({
          hasCompletedOnboarding: false,
          track: null,
          focus: null,
          isSignedIn: false,
          userId: null,
          activeLanguage: 'en',
          languages: ['en'],
          isSubscribed: false,
          countdownSeconds: 3,
          preferredDrillLength: 'quick',
          ttsEnabled: false,
          dailyReminderTime: null,
          themePreference: 'system',
          handsFreeModeEnabled: false,
          streak: initialStreak,
          activeDays: [],
          xp: 0,
          badges: [],
          quickReps: 0,
          cleanFillerStreak: 0,
          cleanNaturalnessStreak: 0,
          totalReps: 0,
          lastRecapSeenDays: 0,
          byLang: { en: emptyLangProgress(), es: emptyLangProgress() },
          lastTipShownReps: 0,
          phrasings: [],
          combo: 0,
          sessionXp: 0,
          sessionScores: [],
          sessionReflexes: [],
          sessionNaturalness: [],
          sessionIssues: 0,
          sessionCleanNatMilestone: null,
          sessionPhrasingChanges: [],
          demoRep: null,
        }),
    }),
    {
      name: 'tbd-app-store',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      // v0 → v1: per-language progress. Fold the old flat fields into byLang.en
      // so existing users keep all their progress.
      migrate: (persisted: any, fromVersion) => {
        if (persisted && fromVersion < 1) {
          persisted.byLang = {
            en: {
              scoreHistory: persisted.scoreHistory ?? [],
              reflexHistory: persisted.reflexHistory ?? [],
              bestReflexMs: persisted.bestReflexMs ?? null,
              bestFluencyScore: persisted.bestFluencyScore ?? null,
              bestCombo: persisted.bestCombo ?? 0,
              repLog: persisted.repLog ?? [],
              dailyPrompts: persisted.dailyPrompts ?? null,
            },
            es: emptyLangProgress(),
          };
          persisted.activeLanguage = persisted.activeLanguage ?? 'en';
          persisted.languages = persisted.languages ?? ['en'];
          delete persisted.scoreHistory;
          delete persisted.reflexHistory;
          delete persisted.bestReflexMs;
          delete persisted.bestFluencyScore;
          delete persisted.bestCombo;
          delete persisted.repLog;
          delete persisted.dailyPrompts;
        }
        return persisted;
      },
      // Persist progress/settings/onboarding — not the transient session buffer.
      partialize: (s) => ({
        hasCompletedOnboarding: s.hasCompletedOnboarding,
        track: s.track,
        focus: s.focus,
        isSignedIn: s.isSignedIn,
        userId: s.userId,
        activeLanguage: s.activeLanguage,
        languages: s.languages,
        isSubscribed: s.isSubscribed,
        countdownSeconds: s.countdownSeconds,
        preferredDrillLength: s.preferredDrillLength,
        ttsEnabled: s.ttsEnabled,
        dailyReminderTime: s.dailyReminderTime,
        themePreference: s.themePreference,
        handsFreeModeEnabled: s.handsFreeModeEnabled,
        streak: s.streak,
        activeDays: s.activeDays,
        xp: s.xp,
        badges: s.badges,
        quickReps: s.quickReps,
        cleanFillerStreak: s.cleanFillerStreak,
        cleanNaturalnessStreak: s.cleanNaturalnessStreak,
        totalReps: s.totalReps,
        lastRecapSeenDays: s.lastRecapSeenDays,
        byLang: s.byLang,
        phrasings: s.phrasings,
        lastTipShownReps: s.lastTipShownReps,
      }),
    }
  )
);

export { FREE_REPS_PER_DAY };

/** The current practice language — for non-React call sites (services). */
export const getActiveLanguage = (): Language => useAppStore.getState().activeLanguage;
