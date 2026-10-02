import Constants from 'expo-constants';
import type { SessionLength } from '../store/useAppStore';

const isExpoGo = Constants.executionEnvironment === 'storeClient';

const DEV_UNLOCK_ALL = false; // 🔒 LOCKED for shipping, true = UNLOCKED for dev testing

export const UNLOCK_ALL = DEV_UNLOCK_ALL || isExpoGo;

/** Features that can live behind the paywall. */
export type PaidFeature =
  | 'unlimited_reps'
  | 'before_after'
  | 'premium_voice'
  | 'live_rehearsal'
  | 'long_sessions' // 8/12/20-cue drills (free is capped at the Standard 5)
  | 'extra_languages'; // free = 1 course (onboarding pick); more courses need Pro


const FREE_FEATURES: Partial<Record<PaidFeature, true>> = {
  premium_voice: true,
};


export function entitled(isSubscribed: boolean, feature?: PaidFeature): boolean {
  if (UNLOCK_ALL) return true;
  if (feature && FREE_FEATURES[feature]) return true;
  return isSubscribed;
}

/** The "Go longer today" lengths gated behind `long_sessions` (8/12/20 cues). */
export function isLongSessionLength(length: SessionLength): boolean {
  return length === 'long' || length === 'deep' || length === 'marathon';
}

/** Resolve a stored length preference for actual use, downgrading to Standard
 * if it's a Pro length the user is no longer entitled to (e.g. lapsed sub). */
export function resolveSessionLength(length: SessionLength, isSubscribed: boolean): SessionLength {
  if (isLongSessionLength(length) && !entitled(isSubscribed, 'long_sessions')) return 'standard';
  return length;
}
