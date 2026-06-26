// Feature gating switch.
//
// DEVELOPMENT: everything is unlocked/free. When you're ready to bring the
// paywall back, flip UNLOCK_ALL to false (or wire `entitled()` to a real
// entitlement check) and the gates below light up again — no other code
// changes needed. See docs/PAYWALL_PLAN.md for which features get gated.
export const UNLOCK_ALL = true;

/** Features intended to live behind the paywall later (free while UNLOCK_ALL). */
export type PaidFeature = 'unlimited_reps' | 'before_after' | 'deep_coaching';

/** True if the user can access a paid feature (always true in dev). */
export function entitled(isSubscribed: boolean, _feature?: PaidFeature): boolean {
  return UNLOCK_ALL || isSubscribed;
}
