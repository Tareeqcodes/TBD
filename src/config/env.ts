import Constants from 'expo-constants';

// Non-secret client config from app.json `extra`. Secrets (OpenAI, Anthropic,
// ElevenLabs) live only in the Supabase Edge Function environment — never here.
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

const filled = (v: string) => !!v && !v.startsWith('REPLACE_WITH');

// --- Supabase. URL + anon key are safe on the client. ---
export const supabaseConfig = {
  url: extra.supabaseUrl ?? '',
  anonKey: extra.supabaseAnonKey ?? '',
};

/** True once the Supabase URL + anon key are filled in app.json. */
export const isSupabaseConfigured =
  filled(supabaseConfig.url) && filled(supabaseConfig.anonKey);

/** Sentry DSN (public, safe on the client). Empty/placeholder → Sentry stays off. */
export const sentryDsn = filled(extra.sentryDsn ?? '') ? extra.sentryDsn : '';

/** True once premium voice is enabled: Supabase configured AND the flag flipped
 *  in app.json. Default OFF so the app uses device TTS until ElevenLabs + the
 *  `tts` Edge Function are set up and deployed. */
export const isTtsConfigured =
  isSupabaseConfigured && extra.premiumVoiceEnabled === 'true';
