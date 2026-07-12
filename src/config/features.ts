import Constants from 'expo-constants';

// Feature gating switch.
//
// The paywall is OFF only inside Expo Go, so JS/UI iteration stays frictionless.
// EVERY real build (preview + production) enforces the paywall — matching the
// pay-to-use model. RevenueCat can't run in Expo Go anyway, so there's nothing
// to test there. To force-unlock in a real build (e.g. a free beta), hard-code
// this to true.
const isExpoGo = Constants.executionEnvironment === 'storeClient';
export const UNLOCK_ALL = isExpoGo;

/** Features intended to live behind the paywall later (free while UNLOCK_ALL). */
export type PaidFeature = 'unlimited_reps' | 'before_after' | 'deep_coaching';

/** True if the user can access a paid feature (always true in dev). */
export function entitled(isSubscribed: boolean, _feature?: PaidFeature): boolean {
  return UNLOCK_ALL || isSubscribed;
}
