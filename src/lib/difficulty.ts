import type { LangProgress } from '../store/useAppStore';

// Phase 5 — adaptive difficulty. A user's demonstrated ability (recent reps)
// picks how hard the app pushes them: which live-rehearsal partner to default to
// and how demanding generated cues are. Pure + tunable so it's easy to test and
// adjust. Everything is derived from the active language's recent reps.

export type SkillTier = 1 | 2 | 3;
export type RehearsalDifficulty = 'Easy' | 'Realistic' | 'Tough';
export type CueDifficulty = 'easy' | 'steady' | 'stretch';

// --- Tunable thresholds ----------------------------------------------------
const WINDOW = 10; // how many recent reps to judge on
const MIN_REPS = 4; // below this we can't judge → ease them in
const STRETCH_FLUENCY = 80; // avg fluency score for the top tier
const STEADY_FLUENCY = 60; // avg fluency score for the middle tier
const STRETCH_CLEAN_RATE = 0.7; // share of recent reps with zero naturalness issues
const STRETCH_REFLEX_MS = 2500; // avg time-to-first-word ceiling for the top tier

const mean = (ns: number[]): number | null =>
  ns.length ? ns.reduce((s, n) => s + n, 0) / ns.length : null;

export interface SkillAssessment {
  tier: SkillTier;
  label: string; // short, user-facing
  rehearsal: RehearsalDifficulty;
  cue: CueDifficulty;
  /** true when there weren't enough reps to judge (defaulted to tier 1). */
  provisional: boolean;
}

const TIER_META: Record<SkillTier, Omit<SkillAssessment, 'tier' | 'provisional'>> = {
  1: { label: 'Warming up', rehearsal: 'Easy', cue: 'easy' },
  2: { label: 'Steady', rehearsal: 'Realistic', cue: 'steady' },
  3: { label: 'Stretch', rehearsal: 'Tough', cue: 'stretch' },
};

/** Compute the user's current skill tier from a language's recent progress. */
export function assessSkill(lp: LangProgress | undefined): SkillAssessment {
  const build = (tier: SkillTier, provisional: boolean): SkillAssessment => ({
    tier,
    provisional,
    ...TIER_META[tier],
  });
  if (!lp) return build(1, true);

  const recent = lp.repLog.slice(-WINDOW);
  const scores = lp.scoreHistory.slice(-WINDOW);
  if (scores.length < MIN_REPS) return build(1, true);

  const fluency = mean(scores) ?? 0;
  const gradedForClean = recent.filter((r) => r.score != null);
  const cleanRate = gradedForClean.length
    ? gradedForClean.filter((r) => (r.naturalnessIssueCount ?? 0) === 0).length / gradedForClean.length
    : 0;
  const reflexAvg = mean(recent.map((r) => r.reflexMs).filter((n): n is number => n != null));

  // Top tier needs fluency AND naturalness AND a quick start. reflexAvg can be
  // null (no timed reps, e.g. curveballs) — don't let that block the top tier.
  if (
    fluency >= STRETCH_FLUENCY &&
    cleanRate >= STRETCH_CLEAN_RATE &&
    (reflexAvg == null || reflexAvg <= STRETCH_REFLEX_MS)
  ) {
    return build(3, false);
  }
  if (fluency >= STEADY_FLUENCY) return build(2, false);
  return build(1, false);
}
