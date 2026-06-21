import type { NavigatorScreenParams } from '@react-navigation/native';
import type { DrillMode, SessionLength } from '../store/useAppStore';

// First-run sequence (Section 5d). Demo rep happens BEFORE signup.
export type OnboardingStackParamList = {
  Welcome: undefined;
  MicPermission: undefined;
  DemoRep: undefined;
  Signup: undefined;
  TrackSelection: undefined;
  BaselineDiagnostic: undefined;
};

// Bottom tabs — the three persistent destinations.
export type MainTabParamList = {
  Home: undefined;
  Progress: undefined;
  Settings: undefined;
};

// Root stack hosts the tabs plus the modal-ish drill flow and gated screens.
export type RootStackParamList = {
  Onboarding: NavigatorScreenParams<OnboardingStackParamList>;
  Main: NavigatorScreenParams<MainTabParamList>;

  ModePicker: undefined;
  DrillSession: {
    mode: DrillMode;
    sessionLength: SessionLength;
    // true when launched from the Morning Warm-up ritual card
    ritual?: boolean;
    // which prompt in the session we're on (0-based)
    promptIndex?: number;
  };
  Feedback: {
    mode: DrillMode;
    sessionLength: SessionLength;
    promptIndex: number;
    totalPrompts: number;
    // local file URI of the rep's recording (null if recording failed)
    audioUri: string | null;
  };
  SessionSummary: {
    mode: DrillMode;
    repsCompleted: number;
  };

  // Daily-ritual cards that are stubbed/locked in v1.
  LiveConversationPrep: undefined;
  EveningReview: undefined;

  Paywall: undefined;
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
