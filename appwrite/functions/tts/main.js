import crypto from 'crypto';
import { Client, Storage } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';

// tts: text → natural speech. The provider-agnostic seam. The app sends
// { text, language, voice }; this returns { status:'ok', audioBase64 }.
//
// Strategy (the whole reason premium voice is affordable):
//   1. Deterministic cache key = sha256(voiceId | language | text).
//   2. Look the audio up in an Appwrite Storage bucket (cross-device cache).
//   3. Miss → generate with ElevenLabs, store it, return it.
// Corrections/prompts repeat heavily, so hits accumulate and cost trends down.
//
// Swapping ElevenLabs for Cartesia/OpenAI is a change to generate() ONLY — the
// client never knows which provider produced the bytes.
//
// Required function environment variables:
//   ELEVENLABS_API_KEY   — ElevenLabs API key
//   ELEVEN_VOICE_EN      — ElevenLabs voice id for English
//   ELEVEN_VOICE_ES      — ElevenLabs voice id for Spanish
// Optional:
//   ELEVEN_MODEL         — default "eleven_multilingual_v2"
//   TTS_BUCKET_ID        — Storage bucket for the cross-device cache. If unset,
//                          every request regenerates (still works, just pricier).
//   MAX_TTS_CHARS        — reject longer text to bound cost (default 600).
//   The dynamic key (x-appwrite-key) needs files.read + files.write on the bucket.

const VOICE_ENV = { en: 'ELEVEN_VOICE_EN', es: 'ELEVEN_VOICE_ES' };

function voiceIdFor(language, env) {
  return env[VOICE_ENV[language] || VOICE_ENV.en] || env.ELEVEN_VOICE_EN || '';
}

function keyFor(voiceId, language, text) {
  const h = crypto.createHash('sha256').update(`${voiceId}|${language}|${text}`).digest('hex');
  return h.slice(0, 36); // valid Appwrite fileId, 144 bits of collision safety
}

async function generate(text, voiceId, env, log) {
  const model = env.ELEVEN_MODEL || 'eleven_multilingual_v2';
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`;
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': env.ELEVENLABS_API_KEY,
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
    log(`ElevenLabs ${r.status}: ${body.slice(0, 200)}`);
    throw new Error(`tts_provider_${r.status}`);
  }
  return Buffer.from(await r.arrayBuffer());
}

function storageClient(req, env) {
  const bucketId = env.TTS_BUCKET_ID;
  if (!bucketId) return null;
  const key = req.headers['x-appwrite-key'];
  if (!key) return null;
  const client = new Client()
    .setEndpoint(env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(key);
  return { storage: new Storage(client), bucketId };
}

export default async ({ req, res, log, error }) => {
  const env = process.env;
  try {
    if (!env.ELEVENLABS_API_KEY) return res.json({ status: 'error', message: 'not_configured' });

    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const text = (body.text || '').toString().trim();
    const language = body.language === 'es' ? 'es' : 'en';
    const maxChars = Number(env.MAX_TTS_CHARS || 600);
    if (!text) return res.json({ status: 'error', message: 'empty_text' });
    if (text.length > maxChars) return res.json({ status: 'error', message: 'text_too_long' });

    const voiceId = voiceIdFor(language, env);
    if (!voiceId) return res.json({ status: 'error', message: 'no_voice' });

    const fileId = keyFor(voiceId, language, text);
    const store = storageClient(req, env);

    // 1. cross-device cache hit?
    if (store) {
      try {
        const bytes = await store.storage.getFileDownload(store.bucketId, fileId);
        const buf = Buffer.from(bytes);
        if (buf.length > 0) return res.json({ status: 'ok', audioBase64: buf.toString('base64') });
      } catch {
        // not cached — fall through to generate
      }
    }

    // 2. generate
    const audio = await generate(text, voiceId, env, log);

    // 3. store for next time (best-effort — never block the response on it)
    if (store) {
      try {
        await store.storage.createFile(
          store.bucketId,
          fileId,
          InputFile.fromBuffer(audio, `${fileId}.mp3`)
        );
      } catch (e) {
        log(`cache store failed (non-fatal): ${e.message}`);
      }
    }

    return res.json({ status: 'ok', audioBase64: audio.toString('base64') });
  } catch (e) {
    error(`tts failed: ${e.message}`);
    return res.json({ status: 'error', message: e.message || 'tts_failed' });
  }
};
