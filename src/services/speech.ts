import * as FileSystem from 'expo-file-system/legacy';
import * as Speech from 'expo-speech';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { supabase } from '../lib/supabase';
import { isTtsConfigured } from '../config/env';
import { entitled } from '../config/features';
import { speechTag } from '../constants/languages';
import { getActiveLanguage, useAppStore, type Language } from '../store/useAppStore';

// The BCP-47 voice tag for a language, honoring the user's chosen accent
// (e.g. en-GB) and falling back to the language default. The accent id IS the tag.
function voiceTagFor(language: Language): string {
  const accent = useAppStore.getState().byLang[language]?.accent;
  return accent || speechTag(language);
}

// Premium voice is a Pro perk (free users stay on device TTS — a real paywall
// reason, and it aligns marginal voice cost with revenue).
function premiumAvailable(): boolean {
  return isTtsConfigured && entitled(useAppStore.getState().isSubscribed, 'premium_voice');
}

// Provider-agnostic voice seam. Callers only ever pass text in and hear audio
// out — they never know (or care) whether it came from ElevenLabs, a cache, or
// the device's built-in TTS. Swap the provider server-side in the /tts function
// and nothing in the app changes.
//
// Flow:  local file cache  →  Supabase /tts (cache → ElevenLabs → store)  →  play
//        …and device TTS as the always-available fallback.

const DIR = (FileSystem.cacheDirectory ?? '') + 'tts/';
let dirReady = false;

async function ensureDir(): Promise<void> {
  if (dirReady || !FileSystem.cacheDirectory) return;
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  dirReady = true;
}

// Deterministic, collision-safe-enough filename for a (voice, language, text).
function cacheKey(text: string, language: string, voice: string): string {
  const s = `${voice}|${language}|${text}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return `${h.toString(36)}-${s.length.toString(36)}`;
}

interface TtsResponse {
  status: string;
  url?: string;
  audioBase64?: string;
}

// Returns a local file URI for the premium audio (cached or freshly generated),
// or null if premium voice isn't available (→ caller falls back to device TTS).
async function resolvePremiumUri(
  text: string,
  language: Language,
  voice: string
): Promise<string | null> {
  if (!premiumAvailable() || !FileSystem.cacheDirectory) return null;
  await ensureDir();

  // Accent is part of the cache key + request so each accent caches separately
  // and the server can pick the matching voice.
  const accent = voiceTagFor(language);
  const localPath = `${DIR}${cacheKey(text, accent, voice)}.mp3`;
  const cached = await FileSystem.getInfoAsync(localPath);
  if (cached.exists) return localPath;

  // Miss → the Edge Function checks its own (cross-device) cache and generates
  // on miss. The user's JWT is attached automatically by supabase-js.
  const { data, error } = await supabase.functions.invoke('tts', {
    body: { text, language, voice, accent },
  });
  const parsed = (error ? null : (data as TtsResponse)) ?? null;
  if (!parsed || parsed.status !== 'ok') return null;

  if (parsed.url) {
    const dl = await FileSystem.downloadAsync(parsed.url, localPath);
    return dl.uri;
  }
  if (parsed.audioBase64) {
    await FileSystem.writeAsStringAsync(localPath, parsed.audioBase64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return localPath;
  }
  return null;
}

let current: AudioPlayer | null = null;

export interface SpeakOptions {
  language?: Language;
  voice?: string;
  onDone?: () => void;
}

/**
 * Warm the cache for texts we know will be spoken soon (e.g. the day's prompts),
 * so playback is instant. Best-effort and silent — no-op when premium voice
 * isn't available (device TTS needs no warming).
 */
export async function prefetch(texts: string[], opts: SpeakOptions = {}): Promise<void> {
  if (!premiumAvailable()) return;
  const language = opts.language ?? getActiveLanguage();
  const voice = opts.voice ?? 'default';
  for (const text of texts) {
    const t = text?.trim();
    if (!t) continue;
    try {
      await resolvePremiumUri(t, language, voice);
    } catch {
      // best-effort — skip failures, they'll just generate lazily on play
    }
  }
}

/** Stop any in-flight premium playback and device TTS. */
export function stopSpeech(): void {
  try {
    Speech.stop();
  } catch {
    // ignore
  }
  if (current) {
    try {
      current.remove();
    } catch {
      // ignore
    }
    current = null;
  }
}

/**
 * Speak `text` with the best available voice. Tries premium (cached/generated),
 * then falls back to device TTS. Never throws into the caller.
 */
export async function speak(text: string, opts: SpeakOptions = {}): Promise<void> {
  const language = opts.language ?? getActiveLanguage();
  const voice = opts.voice ?? 'default';
  stopSpeech();

  let uri: string | null = null;
  try {
    uri = await resolvePremiumUri(text, language, voice);
  } catch {
    uri = null;
  }

  if (uri) {
    try {
      const player = createAudioPlayer(uri);
      current = player;
      try {
        // addListener exists at runtime (AudioPlayer extends SharedObject) but
        // isn't surfaced on the bundled type — cast to reach it.
        (player as unknown as {
          addListener: (e: string, cb: (s: { didJustFinish?: boolean }) => void) => void;
        }).addListener('playbackStatusUpdate', (s) => {
          if (s?.didJustFinish) opts.onDone?.();
        });
      } catch {
        // listener is best-effort; playback still works without it
      }
      player.play();
      return;
    } catch {
      // fall through to device TTS
    }
  }

  Speech.speak(text, {
    language: voiceTagFor(language),
    rate: 0.98,
    onDone: opts.onDone,
    onError: opts.onDone,
    onStopped: opts.onDone,
  });
}
