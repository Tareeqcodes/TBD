// XP, levels, and combo tuning. XP scales with IMPROVEMENT, not participation —
// the most important rule of the gamification phase.

export const XP = {
  base: 10,
  reflexBonus: 5, // faster than your personal average
  fluencyBonus: 5, // higher Fluency Score than your average
  smoothnessBonus: 5, // zero fillers this rep
  comboBonus: 5, // awarded once combo reaches the threshold
  perLevel: 500,
} as const;

export const COMBO = {
  reflexMs: 2000, // a "clean" rep starts within this reflex time
  maxFillers: 1, // ...and has at most this many fillers
  threshold: 3, // combo of this length triggers the bonus + celebration
} as const;

// Streak multiplier grows with the current streak, capped so it stays sane.
export function streakMultiplier(streakCurrent: number): number {
  return 1 + Math.min(streakCurrent, 10) * 0.05; // up to 1.5x at a 10-day streak
}

export function levelFromXp(xp: number): number {
  return Math.floor(xp / XP.perLevel) + 1;
}

export function xpIntoLevel(xp: number): number {
  return xp % XP.perLevel;
}

/** A clean rep = fast start + (near-)zero fillers. Drives the combo. */
export function isCleanRep(reflexMs: number | null, fillerCount: number | null): boolean {
  return reflexMs != null && reflexMs <= COMBO.reflexMs && (fillerCount ?? 0) <= COMBO.maxFillers;
}

export function mean(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return nums.reduce((s, n) => s + n, 0) / nums.length;
}
