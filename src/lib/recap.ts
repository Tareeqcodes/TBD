// "Wrapped"-style recap: surfaced automatically every N active days.

export const RECAP_INTERVAL_DAYS = 7;

export function isRecapAvailable(activeDaysCount: number, lastRecapSeenDays: number): boolean {
  return activeDaysCount - lastRecapSeenDays >= RECAP_INTERVAL_DAYS;
}

export interface RecapStats {
  daysPracticed: number; // in the last RECAP_INTERVAL_DAYS calendar days
  totalReps: number;
  fastestReflexMs: number | null;
  longestCombo: number;
  improvement: number | null; // first → last Fluency Score in the rolling window
}

export function computeRecap(input: {
  activeDays: string[];
  totalReps: number;
  bestReflexMs: number | null;
  bestCombo: number;
  scoreHistory: number[];
}): RecapStats {
  const recent = new Set<string>();
  for (let i = 0; i < RECAP_INTERVAL_DAYS; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    recent.add(d.toISOString().slice(0, 10));
  }
  const daysPracticed = input.activeDays.filter((d) => recent.has(d)).length;
  const h = input.scoreHistory;
  const improvement = h.length >= 2 ? h[h.length - 1] - h[0] : null;
  return {
    daysPracticed,
    totalReps: input.totalReps,
    fastestReflexMs: input.bestReflexMs,
    longestCombo: input.bestCombo,
    improvement,
  };
}
