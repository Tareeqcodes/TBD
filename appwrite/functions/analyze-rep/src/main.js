import { Client, Storage } from 'node-appwrite';
import Anthropic from '@anthropic-ai/sdk';
import { FEEDBACK_SCHEMA, SYSTEM_PROMPT } from './feedbackSchema.js';

// analyze-rep: download a rep's audio from Storage → transcribe with Whisper →
// grade retrieval speed with Claude → return structured feedback.
//
// Required function environment variables:
//   OPENAI_API_KEY        — Whisper (OpenAI)
//   ANTHROPIC_API_KEY     — Claude
//   AUDIO_BUCKET_ID       — Storage bucket holding rep audio
// Optional (server-side rep cap — spec Section 6/8; wire with auth in step 2):
//   USAGE_DATABASE_ID, USAGE_COLLECTION_ID, FREE_REPS_PER_DAY (default 5)
//
// Appwrite injects APPWRITE_FUNCTION_API_ENDPOINT + APPWRITE_FUNCTION_PROJECT_ID,
// and a dynamic API key on the `x-appwrite-key` header (enable it on the function).

export default async ({ req, res, log, error }) => {
  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body ?? {};
  } catch {
    return res.json({ status: 'error', message: 'Invalid request body.' });
  }

  const { fileId, mode, promptText, userId } = body;
  if (!fileId) {
    return res.json({ status: 'error', message: 'Missing fileId.' });
  }

  const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
  const client = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(apiKey);
  const storage = new Storage(client);

  // --- Optional server-side rep cap (authoritative; client cap is bypassable) ---
  try {
    const capped = await checkRepCap(client, userId, log);
    if (capped) return res.json({ status: 'rep_limit' });
  } catch (e) {
    log(`Rep-cap check skipped: ${e.message}`);
  }

  // --- 1. Download audio from Storage ---
  let audioBuffer;
  try {
    const bucketId = process.env.AUDIO_BUCKET_ID;
    const data = await storage.getFileDownload(bucketId, fileId);
    audioBuffer = Buffer.from(data);
  } catch (e) {
    error(`Storage download failed: ${e.message}`);
    return res.json({ status: 'error', message: 'Could not load the recording.' });
  }

  // --- 2. Whisper transcription ---
  let transcript;
  try {
    transcript = await transcribe(audioBuffer);
  } catch (e) {
    error(`Whisper failed: ${e.message}`);
    return res.json({ status: 'error', message: 'Transcription failed.' });
  }

  if (!transcript || transcript.trim().replace(/[.,!?]/g, '').length < 2) {
    return res.json({ status: 'no_speech' });
  }

  // --- 3. Claude feedback (degrade gracefully — playback + transcript still useful) ---
  let feedback = null;
  try {
    feedback = await gradeRep({ transcript, mode, promptText });
  } catch (e) {
    error(`Claude failed: ${e.message}`);
  }

  return res.json({ status: 'ok', transcript, feedback });
};

async function transcribe(audioBuffer) {
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: 'audio/m4a' }), 'rep.m4a');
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
    // Simple, latency-sensitive classification — low effort, no extended thinking.
    output_config: {
      effort: 'low',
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
// usage DB/collection envs are set AND a userId was provided (auth = step 2).
async function checkRepCap(client, userId, log) {
  const dbId = process.env.USAGE_DATABASE_ID;
  const colId = process.env.USAGE_COLLECTION_ID;
  if (!dbId || !colId || !userId) return false;

  const { Databases, ID, Query } = await import('node-appwrite');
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
