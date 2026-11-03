import { supabase } from '../lib/supabase';
import { invokeAnalyze } from './analyzeFn';
import { isSupabaseConfigured } from '../config/env';
import { audioUriToBase64 } from '../lib/audioFile';
import { getActiveLanguage, type Language } from '../store/useAppStore';
import type { PhrasingMemory } from '../lib/phrasingMemory';

// Client access to the server phrasing store (the account-keyed weakness
// profile) on Supabase. The server writes items during rep grading and owns the
// spaced-repetition schedule; the client reads them here and verifies fixes via
// the analyze-rep `grade_phrase` action. Falls back gracefully when offline —
// the local phrasing memory still works.

// Map a Supabase phrasing row → the store's PhrasingMemory shape (the UI reads
// this everywhere). times_seen→count, times_correct→fixedCount.
function mapRow(row: any): PhrasingMemory {
  return {
    said: row.said ?? '',
    natural: row.natural_phrasing ?? '',
    issueType: row.issue_type ?? 'other',
    count: row.times_seen ?? 1,
    fixedCount: row.times_correct ?? 0,
    lastSeen: row.last_seen_at ?? new Date().toISOString(),
    serverId: row.id,
    nextDueAt: row.next_due_at ?? undefined,
    status: row.status,
  };
}

/** Load the user's phrasings for a language (source of truth). [] when off/empty. */
export async function fetchPhrasings(
  userId: string | null,
  language: Language = getActiveLanguage()
): Promise<PhrasingMemory[]> {
  if (!isSupabaseConfigured || !userId) return [];
  try {
    const { data, error } = await supabase
      .from('phrasings')
      .select('*')
      .eq('user_id', userId)
      .eq('language', language)
      .order('last_seen_at', { ascending: false })
      .limit(100);
    if (error || !data) return [];
    return data.map(mapRow);
  } catch {
    return []; // offline — the local memory still applies
  }
}

export interface GradePhraseResult {
  status: 'ok' | 'no_speech' | 'rep_limit' | 'error';
  pass?: boolean;
  closeness?: number;
  transcript?: string;
}

// Verify a spoken fix against its target natural phrasing. The Edge Function
// transcribes (Whisper), scores similarity, and — when phrasingId is given —
// advances or resets that item's spaced-repetition schedule. Silence never passes.
export async function gradePhrase(args: {
  audioUri: string;
  target: string;
  phrasingId?: string;
  userId?: string | null;
  subscribed?: boolean;
}): Promise<GradePhraseResult> {
  if (!isSupabaseConfigured) return { status: 'error' };
  try {
    const audioBase64 = await audioUriToBase64(args.audioUri);
    const data = await invokeAnalyze({
      action: 'grade_phrase',
      audioBase64,
      mimeType: 'audio/m4a',
      target: args.target,
      phrasingId: args.phrasingId,
      subscribed: !!args.subscribed,
      language: getActiveLanguage(),
    });
    return (data as GradePhraseResult) ?? { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}
