import Constants from 'expo-constants';

const isExpoGo = Constants.executionEnvironment === 'storeClient';

const DEV_UNLOCK_ALL = false; // 🔒 LOCKED for shipping, true = UNLOCKED for dev testing

export const UNLOCK_ALL = DEV_UNLOCK_ALL || isExpoGo;

/** Features that can live behind the paywall. */
export type PaidFeature =
  | 'unlimited_reps'
  | 'before_after'
  | 'premium_voice'
  | 'live_rehearsal';


const FREE_FEATURES: Partial<Record<PaidFeature, true>> = {
  premium_voice: true,
};


export function entitled(isSubscribed: boolean, feature?: PaidFeature): boolean {
  if (UNLOCK_ALL) return true;
  if (feature && FREE_FEATURES[feature]) return true;
  return isSubscribed;
}
