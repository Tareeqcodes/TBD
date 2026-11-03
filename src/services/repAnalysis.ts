import { invokeAnalyze } from './analyzeFn';
import { isSupabaseConfigured } from '../config/env';
import { audioUriToBase64 } from '../lib/audioFile';
import { getActiveLanguage, useAppStore, type DrillMode } from '../store/useAppStore';
import type { RepAnalysis } from '../types/feedback';

// Phase 3 — the learner's recurring naturalness errors, sent with each rep so
// the grader prioritizes chronic patterns and catches repeats (vs grading blind).
function buildGradingHistory(): { said: string; better: string; issueType: string }[] {
  return useAppStore
    .getState()
    .phrasings.filter((p) => p.said && p.natural && p.status !== 'owned')
    .sort((a, b) => b.count - b.fixedCount - (a.count - a.fixedCount))
    .slice(0, 6)
    .map((p) => ({ said: p.said, better: p.natural, issueType: p.issueType }));
}

interface AnalyzeArgs {
  audioUri: string;
  mode: DrillMode;
  promptText: string;
  category?: string; // prompt category, stored on captured phrasing items
  userId?: string | null; // anonymous session id (lets the backend cap apply)
  subscribed?: boolean; // paid users skip the daily cap
}

// Send the rep's audio (base64) to the analyze-rep function, which transcribes
// (Whisper) and grades it (Claude). Keys live only in the function.
export async function analyzeRep({
  audioUri,
  mode,
  promptText,
  category,
  userId = null,
  subscribed = false,
}: AnalyzeArgs): Promise<RepAnalysis> {
  if (!isSupabaseConfigured) {
    return {
      status: 'error',
      reason: 'not_configured',
      message: 'Supabase isn’t configured yet — fill supabaseUrl + supabaseAnonKey in app.json (extra).',
    };
  }

  try {
    const audioBase64 = await audioUriToBase64(audioUri);

    const data = await invokeAnalyze({
      audioBase64,
      mimeType: 'audio/m4a',
      mode,
      promptText,
      category,
      userId,
      subscribed,
      language: getActiveLanguage(),
      accent: useAppStore.getState().byLang[getActiveLanguage()]?.accent,
      history: buildGradingHistory(),
    });

    if (!data) {
      // The request itself never completed — genuinely no connection / timeout.
      return { status: 'error', reason: 'network', message: 'Analysis failed — check your connection.' };
    }

    const parsed = data as RepAnalysis;
    // The function answered but reported a failure (API key, Whisper down, …).
    // That is NOT the user being offline — tag it so the UI says what happened.
    if (parsed.status === 'error' && !parsed.reason) {
      return { ...parsed, reason: 'server' };
    }
    return parsed;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Analysis failed.';
    return { status: 'error', reason: 'network', message };
  }
}
