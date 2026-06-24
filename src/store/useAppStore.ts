import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

// --- Domain types --------------------------------------------------------

export type DrillMode = 'speed_round' | 'sentence_completion';

// Two framings, one mechanic. Drives microcopy tone only — never drill logic.
export type Track = 'fluent' | 'anxiety';

// Scenario focus chosen in onboarding (which situations to practice).
export type Focus = 'everyday' | 'work' | 'travel';

export type SessionLength = 'quick' | 'standard'; // 3 vs 5 prompts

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

// --- Store ---------------------------------------------------------------

interface AppState {
  // Onboarding / identity. No login — `userId` is a silent Appwrite anonymous
  // session id (enables the server-side cap + cloud progress backup).
  hasCompletedOnboarding: boolean;
  track: Track | null;
  focus: Focus | null;
  isSignedIn: boolean;
  userId: string | null;

  // Subscription / free-tier gating (real cap is enforced server-side later)
  isSubscribed: boolean;
  repsToday: number;
  repsTodayDate: string | null;

  // Settings
  countdownSeconds: number; // 2–5, default 3
  ttsEnabled: boolean;
  dailyReminderTime: string | null; // "HH:mm" or null = off

  // Progress (persisted)
  streak: StreakState;
  bestReflexMs: number | null;
  scoreHistory: number[];
  /** ISO dates (YYYY-MM-DD) the user practiced — powers the heatmap. */
  activeDays: string[];

  // Current session buffer (transient — not persisted)
  sessionScores: number[];
  sessionReflexes: number[];

  demoRep: Rep | null;

  // --- actions ---
  setTrack: (track: Track) => void;
  setFocus: (focus: Focus) => void;
  setSignedIn: (value: boolean) => void;
  setUserId: (id: string | null) => void;
  /** Overwrite progress fields from a cloud/merged snapshot. */
  hydrateProgress: (p: {
    streak: StreakState;
    bestReflexMs: number | null;
    scoreHistory: number[];
    activeDays: string[];
  }) => void;
  completeOnboarding: () => void;
  setSubscribed: (value: boolean) => void;
  setCountdownSeconds: (seconds: number) => void;
  toggleTts: () => void;
  setDailyReminderTime: (time: string | null) => void;
  setDemoRep: (rep: Rep | null) => void;

  /** Reset the per-session buffer at the start of a drill session. */
  startSession: () => void;
  /** Record a rep's reflex time; returns true if it's a new personal best. */
  recordReflex: (reflexMs: number | null) => boolean;
  /** Append a Fluency Score to the rolling history + the session buffer. */
  recordRep: (score: number | null, reflexMs: number | null) => void;
  /** Apply daily streak math once a session finishes. */
  registerSessionCompleted: () => void;

  resetOnboarding: () => void; // dev helper
}

const FREE_REPS_PER_DAY = 5; // client hint; authoritative cap is server-side
const SCORE_HISTORY_CAP = 30;

const initialStreak: StreakState = { current: 0, longest: 0, lastActiveDate: null };

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
function yesterdayISO(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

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

      streak: initialStreak,
      bestReflexMs: null,
      scoreHistory: [],
      activeDays: [],

      sessionScores: [],
      sessionReflexes: [],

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
        }),
      completeOnboarding: () => set({ hasCompletedOnboarding: true }),
      setSubscribed: (value) => set({ isSubscribed: value }),
      setCountdownSeconds: (seconds) =>
        set({ countdownSeconds: Math.min(5, Math.max(2, seconds)) }),
      toggleTts: () => set((s) => ({ ttsEnabled: !s.ttsEnabled })),
      setDailyReminderTime: (time) => set({ dailyReminderTime: time }),
      setDemoRep: (rep) => set({ demoRep: rep }),

      startSession: () => set({ sessionScores: [], sessionReflexes: [] }),

      recordReflex: (reflexMs) => {
        if (reflexMs == null) return false;
        const prev = get().bestReflexMs;
        const isBest = prev == null || reflexMs < prev;
        if (isBest) set({ bestReflexMs: reflexMs });
        return isBest;
      },

      recordRep: (score, reflexMs) =>
        set((s) => ({
          scoreHistory:
            score != null ? [...s.scoreHistory, score].slice(-SCORE_HISTORY_CAP) : s.scoreHistory,
          sessionScores: score != null ? [...s.sessionScores, score] : s.sessionScores,
          sessionReflexes:
            reflexMs != null ? [...s.sessionReflexes, reflexMs] : s.sessionReflexes,
        })),

      registerSessionCompleted: () => {
        const today = todayISO();
        const { streak, activeDays } = get();
        const nextActiveDays = activeDays.includes(today)
          ? activeDays
          : [...activeDays, today].slice(-400);
        if (streak.lastActiveDate === today) {
          set({ activeDays: nextActiveDays }); // already counted today
          return;
        }
        const current = streak.lastActiveDate === yesterdayISO() ? streak.current + 1 : 1;
        const longest = Math.max(streak.longest, current);
        set({
          streak: { current, longest, lastActiveDate: today },
          activeDays: nextActiveDays,
        });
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
        streak: s.streak,
        bestReflexMs: s.bestReflexMs,
        scoreHistory: s.scoreHistory,
        activeDays: s.activeDays,
      }),
    }
  )
);

export { FREE_REPS_PER_DAY };
