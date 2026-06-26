import Anthropic from '@anthropic-ai/sdk';
import { FEEDBACK_SCHEMA, SYSTEM_PROMPT } from './feedbackSchema.js';

// analyze-rep: receive a rep's audio (base64) → transcribe with Whisper →
// grade retrieval speed with Claude → return structured feedback.
//
// Required function environment variables:
//   OPENAI_API_KEY        — Whisper (OpenAI)
//   ANTHROPIC_API_KEY     — Claude
// Optional (server-side rep cap — spec Section 6/8; wire with auth in step 2):
//   USAGE_DATABASE_ID, USAGE_COLLECTION_ID, FREE_REPS_PER_DAY (default 5)
//
// (Audio arrives inline as base64 — no Storage bucket needed. Expo SDK 54+'s
// fetch can't do React Native multipart uploads, so the client sends bytes
// directly. The function can still archive to Storage later if desired.)

export default async ({ req, res, log, error }) => {
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {};
  } catch {
    return res.json({ status: 'error', message: 'Invalid request body.' });
  }

  const { audioBase64, mimeType, mode, promptText, userId, subscribed } = body;
  if (!audioBase64) {
    return res.json({ status: 'error', message: 'Missing audio.' });
  }

  // --- Server-side rep cap (authoritative; the client cap is bypassable) ---
  // Counts at entry, before any paid Whisper/Claude call, so the cap actually
  // bounds API spend. Paid users are exempt.
  if (!subscribed) {
    try {
      const capped = await checkRepCap(req, userId, log);
      if (capped) return res.json({ status: 'rep_limit' });
    } catch (e) {
      log(`Rep-cap check skipped: ${e.message}`);
    }
  }

  const audioBuffer = Buffer.from(audioBase64, 'base64');

  // --- 1. Whisper transcription ---
  let transcript;
  try {
    transcript = await transcribe(audioBuffer, mimeType || 'audio/m4a');
  } catch (e) {
    error(`Whisper failed: ${e.message}`);
    return res.json({ status: 'error', message: 'Transcription failed.' });
  }

  if (!transcript || transcript.trim().replace(/[.,!?]/g, '').length < 2) {
    return res.json({ status: 'no_speech' });
  }

  // --- 2. Claude feedback (degrade gracefully — playback + transcript still useful) ---
  let feedback = null;
  try {
    feedback = await gradeRep({ transcript, mode, promptText });
  } catch (e) {
    error(`Claude failed: ${e.message}`);
  }

  return res.json({ status: 'ok', transcript, feedback });
};

async function transcribe(audioBuffer, mimeType) {
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: mimeType }), 'rep.m4a');
  form.append('model', 'whisper-1');
  form.append('response_format', 'json');
  // English-only for v1 (spec Section 10) — helps short-clip accuracy.
  form.append('language', 'en');

  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  if (!r.ok) throw new Error(`Whisper ${r.status}: ${await r.text()}`);
  const data = await r.json();
  return data.text ?? '';
}

async function gradeRep({ transcript, mode, promptText }) {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const userPrompt = [
    `Drill mode: ${mode === 'sentence_completion' ? 'Sentence Completion' : 'Speed Round'}`,
    `Prompt shown to the user: ${promptText ?? '(unknown)'}`,
    '',
    'Their spoken response (Whisper transcript):',
    `"""${transcript}"""`,
  ].join('\n');

  const message = await anthropic.messages.create({
    model: 'claude-opus-4-8',
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    // Naturalness/collocation judgment is subtler than the old classification —
    // medium effort improves it; still no extended thinking (latency).
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: FEEDBACK_SCHEMA },
    },
    messages: [{ role: 'user', content: userPrompt }],
  });

  const text = message.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
  return JSON.parse(text);
}

// Returns true when the user is over the free daily cap. No-ops unless the
// usage DB/collection envs are set AND a userId is provided (anonymous session).
// The dynamic API key needs databases.read + databases.write scopes.
async function checkRepCap(req, userId, log) {
  const dbId = process.env.USAGE_DATABASE_ID;
  const colId = process.env.USAGE_COLLECTION_ID;
  if (!dbId || !colId || !userId) return false;

  const { Client, Databases, ID, Query } = await import('node-appwrite');
  const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
  const client = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(apiKey);
  const db = new Databases(client);
  const limit = Number(process.env.FREE_REPS_PER_DAY ?? 5);
  const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const existing = await db.listDocuments(dbId, colId, [
    Query.equal('userId', userId),
    Query.equal('day', today),
    Query.limit(1),
  ]);

  if (existing.total > 0) {
    const doc = existing.documents[0];
    if (doc.count >= limit) return true;
    await db.updateDocument(dbId, colId, doc.$id, { count: doc.count + 1 });
    return false;
  }

  await db.createDocument(dbId, colId, ID.unique(), { userId, day: today, count: 1 });
  return false;
}
