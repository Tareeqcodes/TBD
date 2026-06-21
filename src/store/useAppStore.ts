import { create } from 'zustand';

// --- Domain types --------------------------------------------------------

export type DrillMode = 'speed_round' | 'sentence_completion';

// Two framings, one mechanic. Drives microcopy tone only — never drill logic.
export type Track = 'fluent' | 'anxiety';

export type SessionLength = 'quick' | 'standard'; // 3 vs 5 prompts

export interface StreakState {
  current: number;
  longest: number;
  lastActiveDate: string | null; // ISO date (YYYY-MM-DD)
}

// A single drill attempt. In the nav-shell phase these are placeholders;
// audioUri / transcript / feedback get populated once the loop + APIs land.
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
  // Onboarding / identity
  hasCompletedOnboarding: boolean;
  track: Track | null;
  isSignedIn: boolean;

  // Subscription / free-tier gating (real cap is enforced server-side later)
  isSubscribed: boolean;
  repsToday: number;
  repsTodayDate: string | null;

  // Settings
  countdownSeconds: number; // 2–5, default 3
  ttsEnabled: boolean;
  dailyReminderTime: string | null; // "HH:mm" or null = off

  // Progress
  streak: StreakState;

  // The account-less first rep, held locally until signup attaches it.
  demoRep: Rep | null;

  // --- actions ---
  setTrack: (track: Track) => void;
  setSignedIn: (value: boolean) => void;
  completeOnboarding: () => void;
  setSubscribed: (value: boolean) => void;
  setCountdownSeconds: (seconds: number) => void;
  toggleTts: () => void;
  setDailyReminderTime: (time: string | null) => void;
  setDemoRep: (rep: Rep | null) => void;
  resetOnboarding: () => void; // dev helper
}

const FREE_REPS_PER_DAY = 5; // client-side hint only; authoritative cap is server-side

const initialStreak: StreakState = {
  current: 0,
  longest: 0,
  lastActiveDate: null,
};

export const useAppStore = create<AppState>((set) => ({
  hasCompletedOnboarding: false,
  track: null,
  isSignedIn: false,

  isSubscribed: false,
  repsToday: 0,
  repsTodayDate: null,

  countdownSeconds: 3,
  ttsEnabled: false,
  dailyReminderTime: null,

  streak: initialStreak,

  demoRep: null,

  setTrack: (track) => set({ track }),
  setSignedIn: (value) => set({ isSignedIn: value }),
  completeOnboarding: () => set({ hasCompletedOnboarding: true }),
  setSubscribed: (value) => set({ isSubscribed: value }),
  setCountdownSeconds: (seconds) =>
    set({ countdownSeconds: Math.min(5, Math.max(2, seconds)) }),
  toggleTts: () => set((s) => ({ ttsEnabled: !s.ttsEnabled })),
  setDailyReminderTime: (time) => set({ dailyReminderTime: time }),
  setDemoRep: (rep) => set({ demoRep: rep }),
  resetOnboarding: () =>
    set({
      hasCompletedOnboarding: false,
      track: null,
      isSignedIn: false,
      demoRep: null,
    }),
}));

export { FREE_REPS_PER_DAY };
