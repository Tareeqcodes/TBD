import Constants from 'expo-constants';

// Feature gating switch.
//
// The paywall is OFF only inside Expo Go, so JS/UI iteration stays frictionless.
// EVERY real build (preview + production) enforces the paywall — matching the
// pay-to-use model. RevenueCat can't run in Expo Go anyway, so there's nothing
// to test there. To force-unlock in a real build (e.g. a free beta), hard-code
// this to true.
const isExpoGo = Constants.executionEnvironment === 'storeClient';

// ── DEV TESTING TOGGLE ───────────────────────────────────────────────────────
// While DEV_UNLOCK_ALL is true, EVERY paid feature is unlocked and the hard
// paywall is bypassed — on ANY build, including this dev build. It's ON now so
// you can test every feature.
//
// ► TO RESTORE PRO GATING before shipping: set DEV_UNLOCK_ALL back to false.
//   (With it false, UNLOCK_ALL falls back to `isExpoGo` — the shipping default:
//    unlocked only inside Expo Go, gated in every real build.)
const DEV_UNLOCK_ALL = false;

export const UNLOCK_ALL = DEV_UNLOCK_ALL || isExpoGo;

/** Features intended to live behind the paywall later (free while UNLOCK_ALL). */
export type PaidFeature =
  | 'unlimited_reps'
  | 'before_after'
  | 'deep_coaching'
  | 'premium_voice'
  | 'live_rehearsal';

/** True if the user can access a paid feature (always true in dev). */
export function entitled(isSubscribed: boolean, _feature?: PaidFeature): boolean {
  return UNLOCK_ALL || isSubscribed;
}
