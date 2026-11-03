import { supabase } from '../lib/supabase';
import { isSupabaseConfigured } from '../config/env';

// Shared entry point for the analyze-rep Supabase Edge Function (transcription,
// grading, prompts, rehearsal, hints, phrase-drill). The user's JWT is attached
// automatically by supabase-js, and the function derives the user from it — so
// callers don't need to send a trusted userId. Returns the parsed JSON result,
// or null on a transport failure (so callers can fall back gracefully).
export async function invokeAnalyze(body: Record<string, unknown>): Promise<any | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase.functions.invoke('analyze-rep', { body });
    if (error) return null;
    return data ?? null;
  } catch {
    return null;
  }
}
