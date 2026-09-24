import type { RepFeedback } from '../types/feedback';

// Turns raw rep data into the three skill dials (0–100) and a composite
// Fluency Score. The whole point of the app is retrieval SPEED, so Reflex is
// weighted highest. All pure functions — easy to tune.

const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n));

/** Reflex: time-to-first-word. ~0.7s or faster = elite; 3s+ = slow. */
export function reflexScore(reflexMs: number | null): number | null {
  if (reflexMs == null) return null;
  // 700ms → 100, 3000ms → ~0, linear between.
  return Math.round(clamp(100 - (reflexMs - 700) / 23));
}

/** Flow: words per minute over the speaking window. Conversational ≈ 110–170. */
export function flowWpm(transcript: string, speakingMs: number): number | null {
  const words = transcript.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0 || speakingMs < 500) return null;
  return Math.round(words / (speakingMs / 60000));
}

export function flowScore(wpm: number | null): number | null {
  if (wpm == null) return null;
  // Peak band 120–160 wpm. Falls off when too slow (halting) or too fast (rushed).
  if (wpm >= 120 && wpm <= 160) return 100;
  if (wpm < 120) return Math.round(clamp(40 + ((wpm - 60) / 60) * 60));
  return Math.round(clamp(100 - ((wpm - 160) / 80) * 60)); // >160
}

/** Smoothness: from Claude's hesitation estimate + filler density. */
export function smoothnessScore(feedback: RepFeedback | null): number | null {
  if (!feedback) return null;
  const base = { low: 100, medium: 65, high: 35 }[feedback.hesitation_estimate];
  const fillerPenalty = Math.min(feedback.filler_word_count * 6, 40);
  return Math.round(clamp(base - fillerPenalty));
}

export interface Dials {
  reflex: number | null;
  flow: number | null;
  smoothness: number | null;
}

/** Weighted composite. Uses whatever dials are available (reflex headlines). */
export function fluencyScore({ reflex, flow, smoothness }: Dials): number | null {
  const parts: Array<[number, number]> = []; // [value, weight]
  if (reflex != null) parts.push([reflex, 0.4]);
  if (flow != null) parts.push([flow, 0.25]);
  if (smoothness != null) parts.push([smoothness, 0.35]);
  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((s, [, w]) => s + w, 0);
  const weighted = parts.reduce((s, [v, w]) => s + v * w, 0);
  return Math.round(weighted / totalWeight);
}

export function formatReflex(reflexMs: number | null): string {
  if (reflexMs == null) return '—';
  return `${(reflexMs / 1000).toFixed(1)}s`;
}

/** m:ss from a millisecond duration — minute-aware (60s+ rolls to "1:00", not "0:60"). */
export function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export type NatRating = 'natural' | 'a_little_off' | 'unnatural';

/** Naturalness rating → headline label + a tone key (screens map tone→color). */
export function naturalnessLabel(
  rating: NatRating
): { label: string; tone: 'success' | 'warning' | 'danger' } {
  if (rating === 'natural') return { label: 'Sounded natural', tone: 'success' };
  if (rating === 'a_little_off') return { label: 'A little off', tone: 'warning' };
  return { label: 'Could be more natural', tone: 'danger' };
}

/** Most honest session read: worst rating wins (don't over-flatter). */
export function worstNaturalness(ratings: NatRating[]): NatRating | null {
  if (ratings.length === 0) return null;
  if (ratings.includes('unnatural')) return 'unnatural';
  if (ratings.includes('a_little_off')) return 'a_little_off';
  return 'natural';
}

/** A short, on-thesis qualitative tag for the headline score. */
export function scoreTier(score: number | null): string {
  if (score == null) return '';
  if (score >= 85) return 'Sharp';
  if (score >= 70) return 'Smooth';
  if (score >= 50) return 'Warming up';
  return 'Keep drilling';
}
