import crypto from 'crypto';
import { Client, Storage } from 'node-appwrite';
import { InputFile } from 'node-appwrite/file';

// tts: text → natural speech. The provider-agnostic seam. The app sends
// { text, language, voice }; this returns { status:'ok', audioBase64 }.
//
// Strategy (the whole reason premium voice is affordable):
//   1. Deterministic cache key = sha256(voiceId | language | text).
//   2. Look the audio up in an Appwrite Storage bucket (cross-device cache).
//   3. Miss → generate with Cartesia, store it, return it.
// Corrections/prompts repeat heavily, so hits accumulate and cost trends down.
//
// The provider lives entirely in generate() — the client never knows which
// engine produced the bytes. (Swap to ElevenLabs/OpenAI here and nothing else
// changes.)
//
// Required function environment variables:
//   CARTESIA_API_KEY   — Cartesia API key
//   ENGLISH_VOICE_ID   — Cartesia voice id for English
//   SPANISH_VOICE_ID   — Cartesia voice id for Spanish
// Optional:
//   CARTESIA_MODEL     — default "sonic-2"
//   CARTESIA_VERSION   — Cartesia API version header (default "2024-11-13")
//   TTS_BUCKET_ID      — Storage bucket for the cross-device cache. If unset,
//                        every request regenerates (still works, just pricier).
//   MAX_TTS_CHARS      — reject longer text to bound cost (default 600).
//   The dynamic key (x-appwrite-key) needs files.read + files.write on the bucket.
//
// Daily spend cap (optional safety net — premium voice is free for all users, so
// a spike could otherwise run up the Cartesia bill). Shares the analyze-rep usage
// collection but tracks TTS spend in its own row, so it never competes with rep
// grading. No-ops unless BOTH usage envs are set:
//   USAGE_DATABASE_ID, USAGE_COLLECTION_ID — same collection analyze-rep uses
//        (attrs: userId string, day string, count int, cost float).
//   TTS_DAILY_BUDGET_USD   — daily ceiling for TTS generation (falls back to
//                            GLOBAL_DAILY_BUDGET_USD, then 15).
//   TTS_COST_PER_1K_CHARS  — cost estimate per 1000 chars generated (default 0.03).
//   Only cache MISSES (real Cartesia calls) are counted; cache hits are free.
//   Over budget → returns a normal error, so the client falls back to device TTS.

const VOICE_ENV = { en: 'ENGLISH_VOICE_ID', es: 'SPANISH_VOICE_ID' };

function voiceIdFor(language, env) {
  return env[VOICE_ENV[language] || VOICE_ENV.en] || env.ENGLISH_VOICE_ID || '';
}

function keyFor(voiceId, language, text) {
  const h = crypto.createHash('sha256').update(`${voiceId}|${language}|${text}`).digest('hex');
  return h.slice(0, 36); // valid Appwrite fileId, 144 bits of collision safety
}

async function generate(text, voiceId, language, env, log) {
  const model = env.CARTESIA_MODEL || 'sonic-2';
  const version = env.CARTESIA_VERSION || '2024-11-13';
  const r = await fetch('https://api.cartesia.ai/tts/bytes', {
    method: 'POST',
    headers: {
      'X-API-Key': env.CARTESIA_API_KEY,
      'Cartesia-Version': version,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model_id: model,
      transcript: text,
      voice: { mode: 'id', id: voiceId },
      language,
      output_format: { container: 'mp3', sample_rate: 44100, bit_rate: 128000 },
    }),
  });
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    log(`Cartesia ${r.status}: ${body.slice(0, 200)}`);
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

// TTS row key in the shared usage collection (kept separate from analyze-rep's
// __global__ so TTS spend never blocks rep grading and vice versa).
const TTS_USAGE_KEY = '__tts__';

// Daily TTS spend guard. Returns { over, charge } — check `over` before calling
// Cartesia, then call `charge(chars)` AFTER a successful (cache-miss) generation.
// No-ops (allows everything, charge is a no-op) unless the usage envs are set;
// never blocks TTS on its own failure.
async function ttsBudgetGuard(req, env, log) {
  const noop = { over: false, charge: async () => {} };
  const dbId = env.USAGE_DATABASE_ID;
  const colId = env.USAGE_COLLECTION_ID;
  if (!dbId || !colId) return noop;
  try {
    const { Client, Databases, ID, Query } = await import('node-appwrite');
    const key = req.headers['x-appwrite-key'] ?? env.APPWRITE_API_KEY;
    const db = new Databases(
      new Client()
        .setEndpoint(env.APPWRITE_FUNCTION_API_ENDPOINT)
        .setProject(env.APPWRITE_FUNCTION_PROJECT_ID)
        .setKey(key)
    );
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const budget = Number(env.TTS_DAILY_BUDGET_USD ?? env.GLOBAL_DAILY_BUDGET_USD ?? 15);

    const r = await db.listDocuments(dbId, colId, [
      Query.equal('userId', TTS_USAGE_KEY),
      Query.equal('day', today),
      Query.limit(1),
    ]);
    const doc = r.total > 0 ? r.documents[0] : null;
    const spent = doc?.cost ?? 0;
    if (spent >= budget) return { over: true, charge: async () => {} };

    const charge = async (chars) => {
      const rate = Number(env.TTS_COST_PER_1K_CHARS ?? 0.03);
      const cost = Math.max(0.001, (chars / 1000) * rate);
      try {
        if (doc) {
          await db.updateDocument(dbId, colId, doc.$id, {
            count: (doc.count ?? 0) + 1,
            cost: (doc.cost ?? 0) + cost,
          });
        } else {
          await db.createDocument(dbId, colId, ID.unique(), {
            userId: TTS_USAGE_KEY,
            day: today,
            count: 1,
            cost,
          });
        }
      } catch (e) {
        log(`tts charge failed (non-fatal): ${e.message}`);
      }
    };
    return { over: false, charge };
  } catch (e) {
    log(`tts budget guard skipped: ${e.message}`);
    return noop; // never block TTS on a guard failure
  }
}

export default async ({ req, res, log, error }) => {
  const env = process.env;
  try {
    if (!env.CARTESIA_API_KEY) return res.json({ status: 'error', message: 'not_configured' });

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

    // 2. cache miss → check the daily TTS budget before spending on Cartesia.
    // Over budget returns an error, so the client falls back to device TTS.
    const guard = await ttsBudgetGuard(req, env, log);
    if (guard.over) return res.json({ status: 'error', message: 'tts_budget' });

    // 3. generate, then charge the estimated cost (only real generations count)
    const audio = await generate(text, voiceId, language, env, log);
    await guard.charge(text.length);

    // 4. store for next time (best-effort — never block the response on it)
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
