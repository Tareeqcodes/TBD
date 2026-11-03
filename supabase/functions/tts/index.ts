// deno-lint-ignore-file no-explicit-any
// Supabase Edge Function: tts — text → natural speech (premium voice).
// Provider-agnostic seam: the app sends { text, language, voice, accent } and
// gets back { status:'ok', audioBase64 }. Strategy that keeps premium voice
// affordable: a deterministic cache key = sha256(voiceId|language|text) looked up
// in the `tts-cache` Storage bucket (cross-device); on a miss, generate with
// ElevenLabs, store it, return it. Prompts/corrections repeat, so hits accumulate.
// Swap the provider in generate() and nothing else changes.
//
// Secrets:
//   ELEVENLABS_API_KEY  — ElevenLabs API key (required)
//   ELEVEN_VOICE_EN     — ElevenLabs voice id for English
//   ELEVEN_VOICE_ES     — ElevenLabs voice id for Spanish
//   ELEVEN_MODEL        — model id (default "eleven_multilingual_v2")
//   MAX_TTS_CHARS       — reject longer text to bound cost (default 600)
// SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are injected automatically.
import { createClient } from 'npm:@supabase/supabase-js@2';

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
);
const BUCKET = 'tts-cache';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (obj: unknown) =>
  new Response(JSON.stringify(obj), { headers: { ...CORS, 'Content-Type': 'application/json' } });

function voiceIdFor(language: string): string {
  const en = Deno.env.get('ELEVEN_VOICE_EN') || '';
  const es = Deno.env.get('ELEVEN_VOICE_ES') || '';
  return language === 'es' ? es || en : en || es;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function generate(text: string, voiceId: string): Promise<Uint8Array> {
  const model = Deno.env.get('ELEVEN_MODEL') || 'eleven_multilingual_v2';
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
    method: 'POST',
    headers: {
      'xi-api-key': Deno.env.get('ELEVENLABS_API_KEY') || '',
      'Content-Type': 'application/json',
      Accept: 'audio/mpeg',
    },
    body: JSON.stringify({
      text,
      model_id: model,
      voice_settings: { stability: 0.5, similarity_boost: 0.75 },
    }),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    console.log(`ElevenLabs ${r.status}: ${body.slice(0, 200)}`);
    throw new Error(`tts_provider_${r.status}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    if (!Deno.env.get('ELEVENLABS_API_KEY')) return json({ status: 'error', message: 'not_configured' });

    const body = await req.json().catch(() => ({}));
    const text = (body.text || '').toString().trim();
    const language = body.language === 'es' ? 'es' : 'en';
    const maxChars = Number(Deno.env.get('MAX_TTS_CHARS') || 600);
    if (!text) return json({ status: 'error', message: 'empty_text' });
    if (text.length > maxChars) return json({ status: 'error', message: 'text_too_long' });

    const voiceId = voiceIdFor(language);
    if (!voiceId) return json({ status: 'error', message: 'no_voice' });

    const path = `${(await sha256Hex(`${voiceId}|${language}|${text}`)).slice(0, 40)}.mp3`;

    // 1. cross-device cache hit?
    const { data: cached } = await admin.storage.from(BUCKET).download(path);
    if (cached) {
      const bytes = new Uint8Array(await cached.arrayBuffer());
      if (bytes.length > 0) return json({ status: 'ok', audioBase64: bytesToB64(bytes) });
    }

    // 2. generate with ElevenLabs
    const audio = await generate(text, voiceId);

    // 3. store for next time (best-effort — never block the response)
    try {
      await admin.storage.from(BUCKET).upload(path, audio, { contentType: 'audio/mpeg', upsert: true });
    } catch (e: any) {
      console.log(`cache store failed (non-fatal): ${e.message}`);
    }

    return json({ status: 'ok', audioBase64: bytesToB64(audio) });
  } catch (e: any) {
    console.log(`tts failed: ${e.message}`);
    return json({ status: 'error', message: e.message || 'tts_failed' });
  }
});
