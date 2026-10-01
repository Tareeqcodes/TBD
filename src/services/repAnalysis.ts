import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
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
  if (!isAppwriteConfigured) {
    return {
      status: 'error',
      reason: 'not_configured',
      message:
        'Appwrite isn’t configured yet — fill the IDs in app.json (extra) and deploy the analyze-rep function.',
    };
  }

  try {
    const audioBase64 = await audioUriToBase64(audioUri);

    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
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
      }),
      false // sync — we want the result back in this call
    );

    if (!execution.responseBody) {
      return {
        status: 'error',
        reason: 'server',
        message: `No body (exec status=${execution.status}, http=${execution.responseStatusCode}). A "failed" status = the function crashed or timed out — check its Executions log.`,
      };
    }

    const parsed = JSON.parse(execution.responseBody) as RepAnalysis;
    // The function answered but reported a failure (bad/missing API key,
    // Whisper down, …). That is NOT the user being offline — tag it so the UI
    // says what actually happened.
    if (parsed.status === 'error' && !parsed.reason) {
      return { ...parsed, reason: 'server' };
    }
    return parsed;
  } catch (err) {
    // The request itself never completed — genuinely no connection.
    const message = err instanceof Error ? err.message : 'Analysis failed.';
    return { status: 'error', reason: 'network', message };
  }
}
