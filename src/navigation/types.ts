import type { NavigatorScreenParams } from '@react-navigation/native';
import type { DrillMode, SessionLength } from '../store/useAppStore';
import type { PromptCategory } from '../constants/prompts';

// Redesigned first-run: Welcome → Language → Enable mic → First scenario →
// Result → Focus (post-payoff, multi-select). Track was removed — the rep
// measures naturalness directly.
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
  // Sign-in gate — shown after onboarding until a real Apple/Google account is
  // signed in (login is mandatory; there is no anonymous session).
  Login: undefined;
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
    // ECHO loop: when set, this is a re-record of the natural rephrasing (not a
    // session rep). The drill shows this exact sentence as the cue and, on
    // completion, routes to EchoResult instead of Feedback.
    echoTarget?: string;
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
    // Which flow produced this session — lets Summary send "Run another set"
    // and "Done" back to the right place. Omitted = the normal drill flow.
    origin?: 'drill' | 'curveball';
  };

  // "Drill your slippery phrases" — a spaced-repetition session over the tricky
  // phrasings from the Phrasebook (reads them from the store).
  PhraseDrill: undefined;

  // ECHO loop result — a light confirmation after re-recording the natural
  // phrasing. Pops back to the Feedback screen it was launched from.
  EchoResult: {
    // the natural sentence the user was echoing
    target: string;
    // local file URI of the echo recording (null if recording failed)
    audioUri: string | null;
  };

  EveningReview: undefined;
  // Brief (pick how hard) → live turn-based rehearsal → done. The Practice
  // library's "What are you rehearsing?" input lands here directly.
  LiveRehearsal: { scenario: string };

  Recap: undefined;
  BeforeAfter: undefined;
  // `required` = the hard gate after onboarding (no dismiss); undefined = a
  // soft upsell opened from a locked feature (dismissible).
  // `required` = the hard gate after onboarding (no dismiss); `context` swaps
  // the paywall headline for a feature-specific hook ('long_sessions' etc).
  Paywall: { required?: boolean; context?: 'long_sessions' | 'before_after' | 'premium_voice' | 'live_rehearsal' } | undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
