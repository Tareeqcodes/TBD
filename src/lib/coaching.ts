import type { RepLogEntry } from '../store/useAppStore';
import { CATEGORY_LABELS, type PromptCategory } from '../constants/prompts';

// Adaptive coaching — aggregates the per-rep log into named, specific
// observations. Computed entirely locally (no extra API cost).

export interface CoachPattern {
  id: string;
  kind: 'naturalness' | 'filler' | 'reflex' | 'category';
  observation: string; // specific and named, not generic
  tip: string; // one concrete suggestion
  severity: number; // for ranking
}

const RECENT = 10;
const MIN_REPS = 4;

const FILLER_TIPS: Record<string, string> = {
  like: "Swap “like” for a half-second pause — silence reads as confidence, not a gap.",
  um: "When you feel an “um” coming, breathe instead. A pause beats a filler.",
  uh: "Replace “uh” with a brief stop. Your listener barely notices a pause.",
  so: "You're starting sentences with “so” — try leading with the point itself.",
  'you know': "“You know” is a comfort word — trust that your listener is following.",
  actually: "Drop “actually” unless you're correcting something — it's usually filler.",
  basically: "“Basically” signals a summary you can just... say. Cut it.",
  literally: "Save “literally” for when something is literally true.",
};

function labelFor(category: string): string {
  return CATEGORY_LABELS[category as PromptCategory] ?? category;
}

function avg(nums: number[]): number | null {
  return nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : null;
}

export function detectPatterns(repLog: RepLogEntry[]): CoachPattern[] {
  const recent = repLog.slice(-RECENT);
  if (recent.length < MIN_REPS) return [];
  const patterns: CoachPattern[] = [];

  // 0. Recurring naturalness / word-pairing issues (the primary signal)
  const offReps = recent.filter(
    (r) => (r.naturalnessIssueCount ?? 0) > 0 || (r.naturalness && r.naturalness !== 'natural')
  ).length;
  if (offReps >= Math.max(4, Math.ceil(recent.length * 0.4))) {
    patterns.push({
      id: 'naturalness',
      kind: 'naturalness',
      observation: `Your phrasing has sounded a little off in ${offReps} of your last ${recent.length} reps — usually word pairings.`,
      tip: 'Collect the verb+noun combos natives use (make a decision, take a break, pay attention) and reach for those.',
      severity: 120 + offReps,
    });
  }

  // 1. Frequent filler word (how many recent reps contained it)
  const repsWithWord = new Map<string, number>();
  for (const rep of recent) {
    const unique = new Set(rep.fillerWords.map((w) => w.toLowerCase().trim()).filter(Boolean));
    for (const w of unique) repsWithWord.set(w, (repsWithWord.get(w) ?? 0) + 1);
  }
  let topWord: string | null = null;
  let topCount = 0;
  for (const [w, c] of repsWithWord) {
    if (c > topCount) {
      topWord = w;
      topCount = c;
    }
  }
  if (topWord && topCount >= Math.max(4, Math.ceil(recent.length * 0.4))) {
    patterns.push({
      id: `filler-${topWord}`,
      kind: 'filler',
      observation: `You lean on “${topWord}” — it showed up in ${topCount} of your last ${recent.length} reps.`,
      tip: FILLER_TIPS[topWord] ?? `“${topWord}” is becoming a crutch — try a short pause in its place.`,
      severity: 100 + topCount,
    });
  }

  // 2. Slow reflex trend
  const reflexes = recent.map((r) => r.reflexMs).filter((n): n is number => n != null);
  const avgReflex = avg(reflexes);
  if (avgReflex != null && reflexes.length >= MIN_REPS && avgReflex > 2500) {
    patterns.push({
      id: 'reflex-slow',
      kind: 'reflex',
      observation: `Your starts run slow — averaging ${(avgReflex / 1000).toFixed(1)}s to your first word.`,
      tip: "Don't wait for the perfect opening — start with your gut reaction, even mid-thought.",
      severity: 80 + Math.round((avgReflex - 2500) / 100),
    });
  }

  // 3. Weakest category (lower scores than overall)
  const wc = weakCategory(repLog);
  if (wc) {
    patterns.push({
      id: `category-${wc.category}`,
      kind: 'category',
      observation: `${wc.label} prompts trip you up most — your scores there run lower.`,
      tip: `Run a few ${wc.label.toLowerCase()} prompts back-to-back to build that reflex.`,
      severity: 60 + Math.round(wc.gap),
    });
  }

  return patterns.sort((a, b) => b.severity - a.severity);
}

export interface WeakCategory {
  category: string;
  label: string;
  gap: number; // how far below the overall average this category scores
}

export function weakCategory(repLog: RepLogEntry[]): WeakCategory | null {
  const scored = repLog.filter((r) => r.score != null && r.category && r.category !== 'unknown');
  if (scored.length < MIN_REPS) return null;

  const byCat = new Map<string, number[]>();
  for (const r of scored) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category)!.push(r.score as number);
  }
  const overall = avg(scored.map((r) => r.score as number))!;

  let worst: WeakCategory | null = null;
  for (const [cat, scores] of byCat) {
    if (scores.length < 2) continue;
    const catAvg = avg(scores)!;
    const gap = overall - catAvg;
    if (gap >= 8 && (!worst || gap > worst.gap)) {
      worst = { category: cat, label: labelFor(cat), gap };
    }
  }
  return worst;
}

/** The single most actionable tip right now, or null. */
export function coachTipFor(repLog: RepLogEntry[]): string | null {
  const patterns = detectPatterns(repLog);
  return patterns.length ? patterns[0].tip : null;
}
