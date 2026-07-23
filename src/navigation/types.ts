import type { NavigatorScreenParams } from '@react-navigation/native';
import type { DrillMode, SessionLength } from '../store/useAppStore';
import type { PromptCategory } from '../constants/prompts';

// First-run sequence — matches the onboarding mockup, then the track screen.
// Welcome → Enable mic → First scenario → Result (+ save progress) → Focus →
// Track ("which sounds more like you") → main app.
export type OnboardingStackParamList = {
  Welcome: undefined;
  LanguageSelection: undefined;
  EnableMic: undefined;
  FirstScenario: undefined;
  Result: {
    audioUri: string | null;
    reflexMs: number | null;
    durationMs: number;
  };
  Focus: undefined;
  TrackSelection: undefined;
};

// Bottom tabs — the persistent destinations.
export type MainTabParamList = {
  Home: undefined;
  Practice: undefined;
  Progress: undefined;
  Settings: undefined;
};

// Root stack hosts the tabs plus the modal-ish drill flow and gated screens.
export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabParamList>;

  DrillSession: {
    mode: DrillMode;
    sessionLength: SessionLength;
    // true when launched from the Morning Warm-up ritual card
    ritual?: boolean;
    // which prompt in the session we're on (0-based)
    promptIndex?: number;
    // adaptive coaching: lock this session to a weak category (Phase 3.2)
    coachCategory?: PromptCategory;
    // explicit prompt list (Live Conversation Prep rehearse / Evening Review)
    customPrompts?: string[];
    // per-session shuffle seed so prompts vary between sessions but stay stable
    // across a session's reps. Generated at launch; threaded rep-to-rep.
    sessionSeed?: number;
  };
  Feedback: {
    mode: DrillMode;
    sessionLength: SessionLength;
    promptIndex: number;
    totalPrompts: number;
    // the exact prompt text shown for this rep (handles daily/coaching prompts)
    promptText: string;
    // resolved category for this rep ('unknown' for AI-generated morning prompts)
    category: string;
    // local file URI of the rep's recording (null if recording failed)
    audioUri: string | null;
    // time-to-first-word in ms (null if no speech detected)
    reflexMs: number | null;
    // total recorded length in ms
    durationMs: number;
    // adaptive coaching category in play, if any
    coachCategory?: PromptCategory;
    // true when this is a Morning Warm-up (uses the day's generated prompts)
    ritual?: boolean;
    // explicit prompt list (rehearse / evening review) — propagated to next prompt
    customPrompts?: string[];
    // per-session shuffle seed — threaded back to the next rep's DrillSession.
    sessionSeed?: number;
    // Feature 1 — the Stuck Helper hint fired during this rep (user froze).
    usedHint?: boolean;
  };
  SessionSummary: {
    mode: DrillMode;
    repsCompleted: number;
  };

  // Daily-ritual cards that are stubbed/locked in v1. `scenario` deep-links
  // from the Practice library straight to building that cheat sheet.
  LiveConversationPrep: { scenario?: string } | undefined;
  EveningReview: undefined;
  Rehearsal: { scenario: string };
  // Real-time voice rehearsal (Pro). Stage 0 runs on a mocked adapter; Stages
  // 1–3 swap in the LiveKit + Cartesia transport behind the same screen.
  LiveRehearsal: { scenario: string };

  Recap: undefined;
  BeforeAfter: undefined;
  // `required` = the hard gate after onboarding (no dismiss); undefined = a
  // soft upsell opened from a locked feature (dismissible).
  Paywall: { required?: boolean } | undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
