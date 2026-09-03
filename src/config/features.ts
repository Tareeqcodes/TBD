import Constants from 'expo-constants';

const isExpoGo = Constants.executionEnvironment === 'storeClient';

const DEV_UNLOCK_ALL = false; // 🔒 LOCKED for shipping, true = UNLOCKED for dev testing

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
