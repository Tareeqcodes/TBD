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
import { defaultAccent, type Level } from '../constants/languages';
import {
  applyRepToPhrasings,
  phraseKey,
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
export type Focus = 'work' | 'social' | 'hard';
export type SessionLength = 'quick' | 'standard' | 'long' | 'deep' | 'marathon';
// UI appearance: follow the OS ('system') or force a scheme.
export type ThemePreference = 'system' | 'light' | 'dark';
// Which provider the current account signed in with.
export type AuthProvider = 'apple' | 'google' | null;
/** The signed-in user's identity, as returned by the auth service. */
export interface AuthUser {
  id: string;
  name: string | null;
  email: string | null;
  provider: AuthProvider;
}

export interface StreakState {
  current: number;
  longest: number;
  lastActiveDate: string | null; // ISO date (YYYY-MM-DD)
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
  // Speaking duration of this rep (ms) — accrued into the language's spokenMs.
  durationMs?: number;
}

// A rep whose AI scoring failed (usually offline / a flaky connection). Persisted
// so the recording + its context survive an app restart, and re-scored in the
// background so feedback is never silently lost.
export interface PendingRep {
  id: string;
  language: Language;
  audioUri: string; // durable (persistRecording'd) file uri
  promptText: string;
  mode: DrillMode;
  category: string;
  reflexMs: number | null;
  durationMs: number;
  usedHint: boolean;
  createdAt: string;
  attempts: number;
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
  /** A streak freeze was auto-spent this session to bridge a single missed day. */
  frozen: boolean;
  /** Freezes remaining after this session (for UI). */
  freezesLeft: number;
}

// Gamification fields SHARED across languages (one JSON blob in the cloud).
export interface GamificationSnapshot {
  xp: number;
  badges: BadgeId[];
  quickReps: number;
  cleanFillerStreak: number;
  totalReps: number;
}

// Per-language skill progress. `repLog` is local-only (not cloud-synced); the
// numeric histories/bests ARE backed up per language.
export interface LangProgress {
  scoreHistory: number[];
  reflexHistory: number[];
  bestReflexMs: number | null;
  bestFluencyScore: number | null;
  bestCombo: number;
  repLog: RepLogEntry[];
  // Cumulative speaking time in this language (sum of rep durations).
  spokenMs: number;
  // Per-language preferences: accent (BCP-47 voice tag) + self-set CEFR level.
  accent: string;
  level: Level | null;
}

// The cloud-synced subset of a language's progress (no local-only fields).
export type LangProgressSnapshot = Omit<LangProgress, 'repLog'>;

export const emptyLangProgress = (language: Language = 'en'): LangProgress => ({
  scoreHistory: [],
  reflexHistory: [],
  bestReflexMs: null,
  bestFluencyScore: null,
  bestCombo: 0,
  repLog: [],
  spokenMs: 0,
  accent: defaultAccent(language),
  level: null,
});

// --- Store ---------------------------------------------------------------

interface AppState {
  // Identity — a real Apple/Google account (Supabase Auth). userId is null until
  // the user signs in; it is restored from the local Supabase session at bootstrap.
  hasCompletedOnboarding: boolean;
  focus: Focus[];
  userId: string | null;
  // Signed-in profile (persisted so a returning user's name/avatar shows on the
  // Login screen before they re-authenticate).
  userName: string | null;
  userEmail: string | null;
  authProvider: AuthProvider;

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
  /** Streak freezes on hand — auto-spent to bridge a single missed day. */
  streakFreezes: number;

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
  // Transient: set when a rep/drill changed phrasings, so Home resyncs from the
  // server on next focus WITHOUT polling every focus. Not persisted.
  phrasingsDirty: boolean;
  // Reps whose AI scoring failed (offline) — re-scored in the background.
  pendingReps: PendingRep[];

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

  // --- actions ---
  setFocus: (focus: Focus[]) => void;
  setActiveLanguage: (language: Language) => void;
  setLanguages: (languages: Language[]) => void;
  /** Add a language course (Pro) without changing the active one. */
  addLanguage: (language: Language) => void;
  /** Set a language's accent (BCP-47 voice tag). */
  setAccent: (language: Language, accent: string) => void;
  /** Set a language's self-selected CEFR level. */
  setLevel: (language: Language, level: Level) => void;
  setUserId: (id: string | null) => void;
  /** Record the signed-in account (id + profile + provider). */
  setAuthUser: (user: AuthUser) => void;
  /**
   * Drop the live session (sign-out or an expired/absent session at bootstrap):
   * clears userId so the gate routes to Login, but KEEPS the remembered
   * name/email/provider so the returning user gets the "welcome back" screen.
   * Full identity wipe is deleteAllData ("Delete my data").
   */
  clearAuthUser: () => void;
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

  /** Reset per-session state at the start of a drill session. */
  startSession: () => void;
  /** Process a completed rep: XP, combo, bests, badges. Returns what changed. */
  completeRep: (input: RepInput) => RepOutcome;
  /** Fold a rep's naturalness issues into the local phrasing memory. */
  recordRepPhrasings: (issues: RepIssue[]) => RepPhrasingChange;
  /** Replace the local phrasing list from the server (source of truth). */
  hydratePhrasings: (list: PhrasingMemory[]) => void;
  /** Clear the "phrasings changed" flag after a resync. */
  clearPhrasingsDirty: () => void;
  /**
   * Credit a deliberate practice of a slippery phrase (the "Drill your slippery
   * phrases" session): bumps its fixedCount so it graduates toward "owned".
   */
  reinforcePhrasing: (said: string) => void;

  // --- Offline scoring queue ---------------------------------------------
  /** Queue a rep whose scoring failed, so it can be re-scored later. */
  enqueuePendingRep: (
    rep: Omit<PendingRep, 'id' | 'createdAt' | 'attempts'>
  ) => void;
  /** Remove a queued rep (scored, or given up on). */
  resolvePendingRep: (id: string) => void;
  /** Note another failed re-score attempt (for give-up capping). */
  bumpPendingAttempt: (id: string) => void;
  /**
   * Fold a re-scored (previously-queued) rep into DURABLE progress only —
   * repLog, bests, histories, totalReps, phrasings. Deliberately does NOT touch
   * the live-session buffers / combo / streak, so a background flush can't
   * corrupt an in-progress or future session's stats.
   */
  applyRetroRep: (input: RepInput, language: Language, issues: RepIssue[]) => void;

  /** Apply daily streak math + session badges once a session finishes. */
  registerSessionCompleted: () => SessionOutcome;
  /** Mark the current recap as viewed (resets the 7-day recap cadence). */
  markRecapSeen: () => void;
  /** Return a rare micro-coaching tip (cooldown-gated), or null. */
  consumeCoachTip: () => string | null;

  /** Wipe ALL local data back to a fresh-install state (for "Delete my data"). */
  deleteAllData: () => void;
}

const FREE_REPS_PER_DAY = 5;
const HISTORY_CAP = 30;

// Streak freeze: free & automatic. Hold up to MAX; earn +1 every EARN_EVERY
// active days; a single missed day auto-spends one to keep the streak alive.
const MAX_FREEZES = 2;
const FREEZE_EARN_EVERY = 5;

const initialStreak: StreakState = { current: 0, longest: 0, lastActiveDate: null };
const twoDaysAgoISO = () => new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

const todayISO = () => new Date().toISOString().slice(0, 10);
const yesterdayISO = () => new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      hasCompletedOnboarding: false,
      focus: [],
      userId: null,
      userName: null,
      userEmail: null,
      authProvider: null,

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
      streakFreezes: 0,

      xp: 0,
      badges: [],
      quickReps: 0,
      cleanFillerStreak: 0,
      cleanNaturalnessStreak: 0,
      totalReps: 0,
      lastRecapSeenDays: 0,

      byLang: { en: emptyLangProgress('en'), es: emptyLangProgress('es') },
      lastTipShownReps: 0,
      phrasings: [],
      phrasingsDirty: false,
      pendingReps: [],

      combo: 0,
      sessionXp: 0,
      sessionScores: [],
      sessionReflexes: [],
      sessionNaturalness: [],
      sessionIssues: 0,
      sessionCleanNatMilestone: null,
      sessionPhrasingChanges: [],

      setFocus: (focus) => set({ focus }),
      setActiveLanguage: (language) =>
        set((s) => ({
          activeLanguage: language,
          // Guarantee a progress entry so UI selectors that index
          // byLang[activeLanguage] can never read undefined.
          byLang: s.byLang[language]
            ? s.byLang
            : { ...s.byLang, [language]: emptyLangProgress(language) },
        })),
      setLanguages: (languages) =>
        set((s) => ({
          languages: languages.length ? languages : ['en'],
          // Keep the active language valid if it was just removed.
          activeLanguage: languages.includes(s.activeLanguage)
            ? s.activeLanguage
            : (languages[0] ?? 'en'),
        })),
      addLanguage: (language) =>
        set((s) =>
          s.languages.includes(language)
            ? {}
            : {
                languages: [...s.languages, language],
                byLang: s.byLang[language]
                  ? s.byLang
                  : { ...s.byLang, [language]: emptyLangProgress(language) },
              }
        ),
      setAccent: (language, accent) =>
        set((s) => ({
          byLang: {
            ...s.byLang,
            [language]: { ...(s.byLang[language] ?? emptyLangProgress(language)), accent },
          },
        })),
      setLevel: (language, level) =>
        set((s) => ({
          byLang: {
            ...s.byLang,
            [language]: { ...(s.byLang[language] ?? emptyLangProgress(language)), level },
          },
        })),
      setUserId: (id) => set({ userId: id }),
      setAuthUser: (user) =>
        set((s) => ({
          userId: user.id,
          // Apple only sends the name on first sign-in; keep the remembered one.
          userName: user.name ?? s.userName,
          userEmail: user.email ?? s.userEmail,
          // Bootstrap (account.get) doesn't know the provider — keep the stored one.
          authProvider: user.provider ?? s.authProvider,
        })),
      // Clear the identity AND profile — on a real sign-out nothing personal
      // should linger on the device (Supabase re-populates name/email on the
      // next sign-in). The inconclusive-network path keeps the id instead of
      // calling this, so a returning user is never wiped just for being offline.
      clearAuthUser: () => set({ userId: null, userName: null, userEmail: null, authProvider: null }),
      hydrateProgress: (p) =>
        set((s) => {
          // Merge cloud per-language numbers in, preserving local-only fields
          // (repLog) that aren't backed up.
          const byLang = { ...s.byLang } as Record<Language, LangProgress>;
          (Object.keys(p.byLang) as Language[]).forEach((lng) => {
            const local = s.byLang[lng] ?? emptyLangProgress(lng);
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

      hydratePhrasings: (list) => set({ phrasings: list, phrasingsDirty: false }),
      clearPhrasingsDirty: () => set({ phrasingsDirty: false }),

      recordRepPhrasings: (issues) => {
        const now = new Date().toISOString();
        const s = get();
        const { next, change } = applyRepToPhrasings(s.phrasings, issues, now);
        const sessionPhrasingChanges: SessionPhrasingChange[] = [
          ...s.sessionPhrasingChanges,
          ...change.seenAgain.map((x) => ({ said: x.said, kind: 'seen' as const, count: x.count })),
          ...change.fixed.map((x) => ({ said: x.said, kind: 'fixed' as const, count: 0 })),
        ];
        // Mark dirty so the next Home focus resyncs from the server (the rep also
        // wrote this phrasing server-side) — without polling on every focus.
        set({ phrasings: next, sessionPhrasingChanges, phrasingsDirty: true });
        return change;
      },

      reinforcePhrasing: (said) => {
        const norm = phraseKey(said);
        const now = new Date().toISOString();
        set((s) => ({
          phrasings: s.phrasings.map((p) =>
            phraseKey(p.said) === norm
              ? { ...p, fixedCount: p.fixedCount + 1, lastSeen: now }
              : p
          ),
          phrasingsDirty: true,
        }));
      },

      enqueuePendingRep: (rep) =>
        set((s) => ({
          pendingReps: [
            ...s.pendingReps,
            {
              ...rep,
              id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
              createdAt: new Date().toISOString(),
              attempts: 0,
            },
          ].slice(-20), // never let the queue grow unbounded
        })),

      resolvePendingRep: (id) =>
        set((s) => ({ pendingReps: s.pendingReps.filter((p) => p.id !== id) })),

      bumpPendingAttempt: (id) =>
        set((s) => ({
          pendingReps: s.pendingReps.map((p) =>
            p.id === id ? { ...p, attempts: p.attempts + 1 } : p
          ),
        })),

      applyRetroRep: (input, language, issues) => {
        const s = get();
        const lp = s.byLang[language] ?? emptyLangProgress(language);
        const { score, reflexMs } = input;
        const newBestReflex =
          reflexMs != null && (lp.bestReflexMs == null || reflexMs < lp.bestReflexMs);
        const newBestFluency =
          score != null && (lp.bestFluencyScore == null || score > lp.bestFluencyScore);

        const entry: RepLogEntry = {
          id: `${Date.now()}-${Math.round(Math.random() * 1e6)}`,
          createdAt: new Date().toISOString(),
          mode: input.mode ?? 'speed_round',
          category: input.category ?? 'unknown',
          promptText: input.promptText ?? '',
          score,
          reflexMs,
          hesitation: input.hesitation ?? null,
          fillerCount: input.fillerCount ?? 0,
          fillerWords: input.fillerWords ?? [],
          audioUri: input.audioUri ?? null,
          naturalness: input.naturalness ?? null,
          naturalnessIssueCount: input.naturalnessIssueCount ?? 0,
          usedHint: input.usedHint ?? false,
        };
        const nextLang: LangProgress = {
          ...lp,
          repLog: [...lp.repLog, entry].slice(-50),
          bestReflexMs: newBestReflex ? reflexMs : lp.bestReflexMs,
          bestFluencyScore: newBestFluency ? score : lp.bestFluencyScore,
          spokenMs: lp.spokenMs + (input.durationMs ?? 0),
          scoreHistory:
            score != null ? [...lp.scoreHistory, score].slice(-HISTORY_CAP) : lp.scoreHistory,
          reflexHistory:
            reflexMs != null ? [...lp.reflexHistory, reflexMs].slice(-HISTORY_CAP) : lp.reflexHistory,
        };
        // Durable phrasing memory — no sessionPhrasingChanges (retro reps aren't
        // part of a live session).
        const { next: nextPhrasings } = applyRepToPhrasings(
          s.phrasings,
          issues,
          new Date().toISOString()
        );
        set({
          byLang: { ...s.byLang, [language]: nextLang },
          totalReps: s.totalReps + 1,
          xp: s.xp + XP.base, // flat XP; no combo/streak multiplier off-session
          phrasings: nextPhrasings,
        });
      },

      completeRep: (input) => {
        const { score, reflexMs, fillerCount } = input;
        const s = get();
        const lp = s.byLang[s.activeLanguage] ?? emptyLangProgress(s.activeLanguage);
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
        };

        // Per-language slice for the active language.
        const nextLang: LangProgress = {
          ...lp,
          repLog: [...lp.repLog, entry].slice(-50),
          bestReflexMs: newBestReflex ? reflexMs : lp.bestReflexMs,
          bestFluencyScore: newBestFluency ? score : lp.bestFluencyScore,
          bestCombo: Math.max(lp.bestCombo, combo),
          spokenMs: lp.spokenMs + (input.durationMs ?? 0),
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
            frozen: false,
            freezesLeft: s.streakFreezes,
          };
        }

        const continued = s.streak.lastActiveDate === yesterdayISO();
        // A single missed day (last active the day before yesterday) can be
        // bridged by a freeze so the streak survives.
        const canFreeze =
          !continued &&
          s.streak.current > 0 &&
          s.streak.lastActiveDate === twoDaysAgoISO() &&
          s.streakFreezes > 0;

        const frozen = canFreeze;
        const current = continued || canFreeze ? s.streak.current + 1 : 1;
        // A freeze keeps the run alive, so it isn't a "comeback".
        const wasBroken =
          !frozen && s.streak.lastActiveDate != null && !continued;
        const isStreakBest = current > s.streak.longest;
        const longest = Math.max(s.streak.longest, current);

        // Freezes: spend one if we froze, then earn +1 every N active days (cap).
        let freezes = s.streakFreezes - (frozen ? 1 : 0);
        if (freezes < MAX_FREEZES && nextActiveDays.length % FREEZE_EARN_EVERY === 0) {
          freezes = Math.min(MAX_FREEZES, freezes + 1);
        }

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
          streakFreezes: freezes,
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
          frozen,
          freezesLeft: freezes,
        };
      },

      markRecapSeen: () => set((s) => ({ lastRecapSeenDays: s.activeDays.length })),

      consumeCoachTip: () => {
        const s = get();
        // Rare by design — at least 5 reps between tips.
        if (s.totalReps - s.lastTipShownReps < 5) return null;
        const tip = coachTipFor((s.byLang[s.activeLanguage] ?? emptyLangProgress(s.activeLanguage)).repLog);
        if (!tip) return null;
        set({ lastTipShownReps: s.totalReps });
        return tip;
      },

      // Full wipe → fresh-install state. Local half of "Delete my data" (the
      // cloud docs, recordings, and session are cleared by the caller).
      deleteAllData: () =>
        set({
          hasCompletedOnboarding: false,
          focus: [],
          userId: null,
          userName: null,
          userEmail: null,
          authProvider: null,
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
          streakFreezes: 0,
          xp: 0,
          badges: [],
          quickReps: 0,
          cleanFillerStreak: 0,
          cleanNaturalnessStreak: 0,
          totalReps: 0,
          lastRecapSeenDays: 0,
          byLang: { en: emptyLangProgress('en'), es: emptyLangProgress('es') },
          lastTipShownReps: 0,
          phrasings: [],
          phrasingsDirty: false,
          combo: 0,
          sessionXp: 0,
          sessionScores: [],
          sessionReflexes: [],
          sessionNaturalness: [],
          sessionIssues: 0,
          sessionCleanNatMilestone: null,
          sessionPhrasingChanges: [],
        }),
    }),
    {
      name: 'tbd-app-store',
      version: 3,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted: any, fromVersion) => {
        // v0 → v1: per-language progress. Fold the old flat fields into byLang.en
        // so existing users keep all their progress.
        if (persisted && fromVersion < 1) {
          persisted.byLang = {
            en: {
              scoreHistory: persisted.scoreHistory ?? [],
              reflexHistory: persisted.reflexHistory ?? [],
              bestReflexMs: persisted.bestReflexMs ?? null,
              bestFluencyScore: persisted.bestFluencyScore ?? null,
              bestCombo: persisted.bestCombo ?? 0,
              repLog: persisted.repLog ?? [],
            },
            es: emptyLangProgress('es'),
          };
          persisted.activeLanguage = persisted.activeLanguage ?? 'en';
          persisted.languages = persisted.languages ?? ['en'];
          delete persisted.scoreHistory;
          delete persisted.reflexHistory;
          delete persisted.bestReflexMs;
          delete persisted.bestFluencyScore;
          delete persisted.bestCombo;
          delete persisted.repLog;
        }
        // v1 → v2: drop keys removed in the cleanup (track/isSignedIn/demoRep and
        // the per-language dailyPrompts cache). Languages are now single-active.
        if (persisted && fromVersion < 2) {
          delete persisted.track;
          delete persisted.isSignedIn;
          delete persisted.demoRep;
          if (Array.isArray(persisted.languages) && persisted.languages.length > 1) {
            const active = persisted.activeLanguage ?? persisted.languages[0] ?? 'en';
            persisted.languages = [active];
          }
          const byLang = persisted.byLang;
          if (byLang && typeof byLang === 'object') {
            for (const k of Object.keys(byLang)) {
              if (byLang[k] && typeof byLang[k] === 'object') delete byLang[k].dailyPrompts;
            }
          }
        }
        // v2 → v3: multi-language relaunch — add per-language spokenMs/accent/level.
        if (persisted && fromVersion < 3) {
          const byLang = persisted.byLang;
          if (byLang && typeof byLang === 'object') {
            for (const k of Object.keys(byLang)) {
              const lp = byLang[k];
              if (lp && typeof lp === 'object') {
                if (typeof lp.spokenMs !== 'number') lp.spokenMs = 0;
                if (typeof lp.accent !== 'string') lp.accent = defaultAccent(k === 'es' ? 'es' : 'en');
                if (lp.level === undefined) lp.level = null;
              }
            }
          }
        }
        return persisted;
      },
      // Runs on every rehydrate (migrate only runs on a version bump). Heals the
      // byLang map so every owned language AND the active one always have an
      // entry — the UI indexes byLang[activeLanguage] directly, so a missing key
      // (corrupted/partial persisted state) would otherwise crash the tab.
      merge: (persisted, current) => {
        const merged = { ...current, ...(persisted as Partial<AppState>) };
        const byLang = { ...current.byLang, ...(merged.byLang ?? {}) } as Record<Language, LangProgress>;
        const languages: Language[] = merged.languages?.length ? merged.languages : ['en'];
        const needed = new Set<Language>([...languages, merged.activeLanguage ?? 'en']);
        needed.forEach((lng) => {
          if (!byLang[lng]) byLang[lng] = emptyLangProgress(lng);
        });
        merged.byLang = byLang;
        merged.languages = languages;
        // Keep the active language one we actually own.
        if (!languages.includes(merged.activeLanguage)) merged.activeLanguage = languages[0];
        return merged;
      },
      // Persist progress/settings/onboarding — not the transient session buffer.
      partialize: (s) => ({
        hasCompletedOnboarding: s.hasCompletedOnboarding,
        focus: s.focus,
        userId: s.userId,
        userName: s.userName,
        userEmail: s.userEmail,
        authProvider: s.authProvider,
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
        streakFreezes: s.streakFreezes,
        xp: s.xp,
        badges: s.badges,
        quickReps: s.quickReps,
        cleanFillerStreak: s.cleanFillerStreak,
        cleanNaturalnessStreak: s.cleanNaturalnessStreak,
        totalReps: s.totalReps,
        lastRecapSeenDays: s.lastRecapSeenDays,
        byLang: s.byLang,
        phrasings: s.phrasings,
        pendingReps: s.pendingReps,
        lastTipShownReps: s.lastTipShownReps,
      }),
    }
  )
);

export { FREE_REPS_PER_DAY };

/** The current practice language — for non-React call sites (services). */
export const getActiveLanguage = (): Language => useAppStore.getState().activeLanguage;
