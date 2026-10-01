// Onboarding — 5-step flow ending at Focus (Track removed in the redesign).
export { WelcomeScreen } from './onboarding/WelcomeScreen';
export { LanguageSelectionScreen } from './onboarding/LanguageSelectionScreen';
export { EnableMicScreen } from './onboarding/EnableMicScreen';
export { FirstScenarioScreen } from './onboarding/FirstScenarioScreen';
export { ResultScreen } from './onboarding/ResultScreen';
export { FocusScreen } from './onboarding/FocusScreen';

// Auth (sign-in gate after onboarding)
export { LoginScreen } from './auth/LoginScreen';

// Main tabs
export { HomeScreen } from './main/HomeScreen';
export { PracticeLibraryScreen } from './main/PracticeLibraryScreen';
export { ProgressScreen } from './main/ProgressScreen';
export { SettingsScreen } from './main/SettingsScreen';

// Languages (Settings → Languages flow: 13c / 13d / 13e)
export { LanguageDetailScreen } from './main/LanguageDetailScreen';
export { AddLanguageScreen } from './AddLanguageScreen';
export { SwitchingHandoffScreen } from './SwitchingHandoffScreen';

// Drill flow
export { DrillSessionScreen } from './drill/DrillSessionScreen';
export { FeedbackScreen } from './drill/FeedbackScreen';
export { EchoResultScreen } from './drill/EchoResultScreen';
export { PhraseDrillScreen } from './drill/PhraseDrillScreen';
export { SessionSummaryScreen } from './drill/SessionSummaryScreen';

// Locked / coming-soon + paywall
export { EveningReviewScreen } from './locked/EveningReviewScreen';
export { RecapScreen } from './RecapScreen';
export { LiveRehearsalScreen } from './LiveRehearsalScreen';
export { BeforeAfterScreen } from './BeforeAfterScreen';
export { PaywallScreen } from './PaywallScreen';
