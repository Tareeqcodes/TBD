import { useAppStore } from '../store/useAppStore';
import { analyzeRep } from './repAnalysis';
import { entitled } from '../config/features';
import { reflexScore, flowWpm, flowScore, smoothnessScore, fluencyScore } from '../lib/metrics';

// Re-scores reps whose AI analysis failed earlier (usually offline). Runs in the
// background — on app open and whenever the app returns to the foreground — so a
// rep's feedback is never silently lost. Successful scores fold straight into
// durable progress (phrasebook, before/after, trends) via applyRetroRep.

let flushing = false;
const MAX_ATTEMPTS = 6;

export async function flushPendingReps(): Promise<void> {
  if (flushing) return;
  if (useAppStore.getState().pendingReps.length === 0) return;
  flushing = true;
  try {
    const queue = [...useAppStore.getState().pendingReps];
    for (const p of queue) {
      const store = useAppStore.getState();
      // Skip if it was resolved elsewhere since we snapshotted.
      if (!store.pendingReps.some((x) => x.id === p.id)) continue;

      let result;
      try {
        result = await analyzeRep({
          audioUri: p.audioUri,
          mode: p.mode,
          promptText: p.promptText,
          category: p.category,
          userId: store.userId,
          subscribed: entitled(store.isSubscribed, 'unlimited_reps'),
        });
      } catch {
        result = { status: 'error' as const, message: 'network' };
      }

      if (result.status === 'ok') {
        const feedback = result.feedback ?? null;
        const transcript = result.transcript ?? '';
        const speakingMs = Math.max(0, p.durationMs - (p.reflexMs ?? 0));
        const wpm = flowWpm(transcript, speakingMs);
        const score = fluencyScore({
          reflex: reflexScore(p.reflexMs),
          flow: flowScore(wpm),
          smoothness: smoothnessScore(feedback),
        });
        store.applyRetroRep(
          {
            score,
            reflexMs: p.reflexMs,
            fillerCount: feedback?.filler_word_count ?? null,
            hesitation: feedback?.hesitation_estimate ?? null,
            fillerWords: feedback?.filler_words_used ?? [],
            naturalness: feedback?.naturalness_rating ?? null,
            naturalnessIssueCount: feedback?.naturalness_issues?.length ?? 0,
            usedHint: p.usedHint,
            durationMs: p.durationMs,
            mode: p.mode,
            category: p.category,
            promptText: p.promptText,
            audioUri: p.audioUri,
          },
          p.language,
          feedback?.naturalness_issues ?? []
        );
        store.resolvePendingRep(p.id);
      } else if (result.status === 'no_speech') {
        // Not "lost feedback" — nothing was said. Drop it.
        store.resolvePendingRep(p.id);
      } else {
        // 'error' (still offline) or 'rep_limit' (free cap) — keep and retry
        // later, giving up only after repeated failures.
        if (p.attempts + 1 >= MAX_ATTEMPTS) {
          store.resolvePendingRep(p.id);
          continue;
        }
        store.bumpPendingAttempt(p.id);
      }
    }
  } finally {
    flushing = false;
  }
}
