import crypto from 'crypto';
import Anthropic from '@anthropic-ai/sdk';
import { AccessToken } from 'livekit-server-sdk';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { FEEDBACK_SCHEMA, systemPromptFor } from './feedbackSchema.js';


const LANGS = {
  en: { name: 'English', whisper: 'en' },
  es: { name: 'Spanish', whisper: 'es' },
};
const langOf = (code) => LANGS[code] || LANGS.en;

// Safe LiveKit participant identity from a (possibly messy) userId.
function sanitizeIdentity(userId) {
  const clean = String(userId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  return clean || `guest_${crypto.randomBytes(6).toString('hex')}`;
}

// --- Sign in with Apple (native) -------------------------------------------
// Apple's public keys, cached across warm invocations.
const APPLE_ISSUER = 'https://appleid.apple.com';
const appleJwks = createRemoteJWKSet(new URL('https://appleid.apple.com/auth/keys'));

// A stable, valid Appwrite user id derived from Apple's `sub` (the permanent,
// per-app user identifier). 'apple' + 30 hex = 35 chars, starts with a letter,
// safe charset — deterministic so the same Apple account always maps to the
// same Appwrite user.
export function appleUserId(sub) {
  const hash = crypto.createHash('sha256').update(String(sub)).digest('hex').slice(0, 30);
  return `apple${hash}`;
}

// Verify a native Apple identity token (signature, issuer, audience) and return
// its payload. `jwks` is injectable for tests; production uses Apple's live keys.
// Exported so the crypto-critical path can be unit-tested without a device build.
export async function verifyAppleIdentityToken(identityToken, { audience, jwks = appleJwks } = {}) {
  if (!identityToken) throw new Error('missing identity token');
  const aud = audience || process.env.APPLE_BUNDLE_ID || 'com.tariqauwal.reflex';
  const { payload } = await jwtVerify(identityToken, jwks, { issuer: APPLE_ISSUER, audience: aud });
  if (!payload.sub) throw new Error('token had no subject');
  return payload;
}

// Verify a native Apple identity token, find/create the Appwrite user, and mint
// a session token ({userId, secret}) the client exchanges via createSession.
// Requires the function's API key to hold users.read + users.write scopes.
async function appleSession({ req, identityToken, fullName, email, log }) {
  const payload = await verifyAppleIdentityToken(identityToken);
  const verifiedEmail = payload.email || email || undefined;
  const userId = appleUserId(payload.sub);

  const { Client, Users } = await import('node-appwrite');
  const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
  const client = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(apiKey);
  const users = new Users(client);

  // Find or create the user (create only on a genuine 404).
  try {
    await users.get(userId);
  } catch (e) {
    if (e?.code && e.code !== 404) throw e;
    const name = (fullName || '').toString().trim().slice(0, 128) || undefined;
    await users.create(userId, verifiedEmail, undefined, undefined, name);
    log(`Created Appwrite user for Apple sub (${userId})`);
  }

  const token = await users.createToken(userId);
  return { userId: token.userId, secret: token.secret };
}

// analyze-rep: receive a rep's audio (base64) → transcribe with Whisper →
// grade retrieval speed with Claude → return structured feedback.
//
// Required function environment variables:
//   OPENAI_API_KEY        — Whisper (OpenAI)
//   ANTHROPIC_API_KEY     — Claude
// Optional cost controls (no-op until the usage DB/collection envs are set):
//   USAGE_DATABASE_ID, USAGE_COLLECTION_ID  — collection attrs: userId(string),
//                                             day(string), count(integer), cost(double)
//   FREE_REPS_PER_DAY        — per-user daily graded-rep cap, non-Pro (default 5)
//   FAIR_USE_REPS_PER_DAY    — per-Pro-user daily graded-rep cap (default 25)
//   FAIR_USE_CONVERSE_PER_DAY— per-Pro-user daily rehearsal-turn cap (default 20)
//   GLOBAL_DAILY_BUDGET_USD  — hard ceiling on estimated AI spend/day across ALL
//                              users and actions (default 25). The real backstop
//                              is still a hard monthly cap in the OpenAI/Anthropic
//                              consoles — this just bounds normal/abusive usage.
//   PHRASING_CAPTURE_ENABLED — set to "true" to turn ON the server-side phrasing
//                              capture. OFF by default: nothing reads that
//                              collection today (client uses a local memory), so
//                              leaving it unset avoids dead writes. Pre-work for
//                              a future cloud store.
//   PHRASING_DATABASE_ID, PHRASING_COLLECTION_ID — target collection for capture
//                              (only used when PHRASING_CAPTURE_ENABLED=true).
//                              See docs/PHRASING_COLLECTION_SETUP.md.
//   The dynamic API key (x-appwrite-key) needs databases.read + databases.write.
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

  // --- Action: generate fresh practice prompts (no audio) ---
  if (body.action === 'suggest_prompts') {
    try {
      const guard = await usageGuard({ req, action: 'suggest_prompts', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const prompts = await suggestPrompts(body.count || 6, body.style || 'morning', body.language, log, body.focus, body.difficulty);
      return res.json({ status: 'ok', prompts });
    } catch (e) {
      error(`Prompt suggestion failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not generate prompts.' });
    }
  }

  // --- Action: generate a Live Conversation Prep cheat sheet (no audio) ---
  if (body.action === 'suggest_cheatsheet') {
    try {
      const guard = await usageGuard({ req, action: 'suggest_cheatsheet', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const sheet = await suggestCheatsheet(body.scenario || 'a casual conversation', body.language, log);
      return res.json({ status: 'ok', ...sheet });
    } catch (e) {
      error(`Cheat sheet failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not build the cheat sheet.' });
    }
  }

  // --- Action: a recovery line tailored to the exact prompt/line on screen —
  // powers "Need a line?" (curveball) and the Stuck Helper (speed round,
  // rehearsal). Called ahead of time (prefetched on early silence) so it's
  // usually already cached client-side by the moment it would be shown. ---
  if (body.action === 'suggest_response_hint') {
    try {
      const guard = await usageGuard({ req, userId: body.userId, action: 'suggest_response_hint', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const hint = await suggestResponseHint(body.promptText || '', body.scenario, body.language, log);
      return res.json({ status: 'ok', ...hint });
    } catch (e) {
      error(`Response hint failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not build a hint.' });
    }
  }

  // --- Action: one turn of the live rehearsal partner (audio optional) ---
  if (body.action === 'converse') {
    try {
      const guard = await usageGuard({ req, action: 'converse', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const result = await converse(
        body.scenario || 'a casual conversation',
        Array.isArray(body.history) ? body.history : [],
        body.audioBase64 || null,
        body.language,
        body.difficulty,
        log
      );
      return res.json({ status: 'ok', ...result });
    } catch (e) {
      error(`Converse failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not continue the conversation.' });
    }
  }

  // --- Action: end-of-rehearsal naturalness debrief (no audio) ---
  if (body.action === 'debrief_conversation') {
    try {
      const guard = await usageGuard({ req, action: 'debrief', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const debrief = await debriefConversation(
        body.scenario || '',
        Array.isArray(body.userLines) ? body.userLines : [],
        body.language,
        log
      );
      return res.json({ status: 'ok', ...debrief });
    } catch (e) {
      error(`Debrief failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not build the debrief.' });
    }
  }

  // --- Action: mint a short-lived LiveKit token for a live rehearsal (no audio) ---
  // Merged here (instead of its own function) to stay within the free-tier
  // 2-function limit. The LiveKit API secret NEVER leaves the server; the client
  // gets only a token scoped to one server-generated private room, plus the ws
  // URL. scenario/language ride along as participant metadata so the agent
  // worker knows which persona to play.
  // Requires env: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET.
  if (body.action === 'mint_live_token') {
    try {
      const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
      if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
        return res.json({ status: 'error', message: 'not_configured' });
      }
      const guard = await usageGuard({ req, userId: body.userId, action: 'mint_live_token', subscribed: body.subscribed, log });
      if (guard.limited) return res.json({ status: 'error', message: 'Daily limit reached.' });
      const identity = sanitizeIdentity(body.userId);
      const scenario = (body.scenario || '').toString().slice(0, 120);
      const tokenLang = body.language === 'es' ? 'es' : 'en';
      const room = `rehearsal_${crypto.randomUUID()}`;
      const at = new AccessToken(LIVEKIT_API_KEY, LIVEKIT_API_SECRET, {
        identity,
        ttl: process.env.LIVE_TOKEN_TTL || '20m',
        metadata: JSON.stringify({ scenario, language: tokenLang }),
      });
      at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
      const token = await at.toJwt();
      return res.json({ status: 'ok', token, url: LIVEKIT_URL, room, identity });
    } catch (e) {
      error(`Live token failed: ${e.message}`);
      return res.json({ status: 'error', message: e.message || 'token_failed' });
    }
  }

  // --- Action: exchange a native Apple identity token for an Appwrite session ---
  // expo-apple-authentication signs the user in on-device and returns an identity
  // token (JWT). We verify it against Apple's public keys, find/create the
  // matching Appwrite user, and mint a session token the client exchanges for a
  // session. No usageGuard (this is auth, not a paid AI call).
  if (body.action === 'apple_session') {
    try {
      const result = await appleSession({
        req,
        identityToken: body.identityToken,
        fullName: body.fullName,
        email: body.email,
        log,
      });
      return res.json({ status: 'ok', ...result });
    } catch (e) {
      error(`Apple session failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Apple sign-in failed.' });
    }
  }

  // --- Action: verify a spoken fix in the "drill your slippery phrases" flow ---
  // Transcribes the attempt and checks it against the target natural phrasing
  // (Whisper only — no Claude). On a real match it advances mastery and pushes
  // the item's spaced-repetition due date out; silence never counts as a pass.
  if (body.action === 'grade_phrase') {
    const gpUser = body.userId;
    const gpLang = langOf(body.language);
    if (!body.audioBase64 || !body.target) {
      return res.json({ status: 'error', message: 'Missing audio or target.' });
    }
    const guard = await usageGuard({ req, userId: gpUser, action: 'grade_phrase', subscribed: body.subscribed, log });
    if (guard.limited) return res.json({ status: 'rep_limit' });
    try {
      const buf = Buffer.from(body.audioBase64, 'base64');
      const t = await transcribe(buf, body.mimeType || 'audio/m4a', gpLang.whisper);
      if (t.noSpeech) {
        if (guard.charged) await refundUsage({ req, userId: gpUser, action: 'grade_phrase', log });
        return res.json({ status: 'no_speech' });
      }
      const closeness = phraseSimilarity(t.text, body.target);
      const pass = closeness >= 0.6;
      if (body.phrasingId && gpUser) {
        await updatePhrasingReview({ req, phrasingId: body.phrasingId, pass, log });
      }
      return res.json({ status: 'ok', transcript: t.text, pass, closeness });
    } catch (e) {
      if (guard.charged) await refundUsage({ req, userId: gpUser, action: 'grade_phrase', log });
      error(`Grade phrase failed: ${e.message}`);
      return res.json({ status: 'error', message: 'Could not grade the phrase.' });
    }
  }

  const { audioBase64, mimeType, mode, promptText, category, userId, subscribed, language } = body;
  if (!audioBase64) {
    return res.json({ status: 'error', message: 'Missing audio.' });
  }
  const lang = langOf(language);

  // --- Server-side cost guard (per-user rep cap + global daily budget) ---
  const repGuard = await usageGuard({ req, userId, action: 'rep', subscribed, log });
  if (repGuard.limited) return res.json({ status: 'rep_limit' });

  const audioBuffer = Buffer.from(audioBase64, 'base64');

  // --- 1. Whisper transcription ---
  let transcription;
  try {
    transcription = await transcribe(audioBuffer, mimeType || 'audio/m4a', lang.whisper);
  } catch (e) {
    error(`Whisper failed: ${e.message}`);
    // Nothing was delivered — don't let a failed upload cost a real rep.
    if (repGuard.charged) await refundUsage({ req, userId, action: 'rep', log });
    return res.json({ status: 'error', message: 'Transcription failed.' });
  }

  // Silence or a Whisper hallucination on empty audio — don't fake feedback.
  if (transcription.noSpeech) {
    if (repGuard.charged) await refundUsage({ req, userId, action: 'rep', log });
    return res.json({ status: 'no_speech' });
  }
  const transcript = transcription.text;

  // --- 2. Claude feedback (degrade gracefully — playback + transcript still useful) ---
  let feedback = null;
  try {
    feedback = await gradeRep({ transcript, mode, promptText, language, history: body.history, log });
  } catch (e) {
    error(`Claude failed: ${e.message}`);
  }

  // --- 3. Capture each naturalness issue as a spaced-repetition phrasing item.
  // Part of THIS execution — no extra client round-trip. Best-effort. ---
  if (feedback?.naturalness_issues?.length) {
    await recordPhrasingItems({
      req,
      userId,
      language: langCode(language),
      promptText,
      category,
      issues: feedback.naturalness_issues,
      log,
    });
  }

  return res.json({ status: 'ok', transcript, feedback });
};

// Normalize a language code to one we store ('en' default).
const langCode = (code) => (LANGS[code] ? code : 'en');

// Persist each naturalness issue as a "phrasing to fix" item for spaced review.
// Deduplicates on a normalized `said` per (user, language): a re-encountered
// phrase bumps timesSeen + lastSeenAt instead of creating a duplicate. Runs
// inside the grade_rep execution; never throws (a DB hiccup can't break
// feedback).
//
// STATUS: kept as pre-work for a future cloud phrasing store, but nothing reads
// this collection today (the client uses a local phrasing memory instead). So
// it is OFF by default — it only runs when PHRASING_CAPTURE_ENABLED === 'true'
// AND the DB/collection envs are set. Leave the flag unset to avoid dead writes
// (extra latency + storage with no consumer).
//
// The dynamic API key (x-appwrite-key) needs databases.read + databases.write.
async function recordPhrasingItems({ req, userId, language, promptText, category, issues, log }) {
  if (process.env.PHRASING_CAPTURE_ENABLED !== 'true') return; // disabled: no consumer yet
  const dbId = process.env.PHRASING_DATABASE_ID;
  const colId = process.env.PHRASING_COLLECTION_ID;
  if (!dbId || !colId) return; // not configured yet
  if (!userId) return; // nothing to key the item on

  try {
    const { Client, Databases, ID, Query, Permission, Role } = await import('node-appwrite');
    const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(apiKey);
    const db = new Databases(client);
    const now = new Date().toISOString();
    const sourcePromptId = promptSlug(promptText);

    // Sequential (not parallel) so two identical issues in one rep dedup against
    // each other rather than racing into two rows.
    for (const iss of issues) {
      const said = (iss.said || '').trim();
      const natural = (iss.better || '').trim();
      if (!said || !natural) continue;
      // Robust dedup key (article-insensitive) so near-duplicate slips merge.
      const normalizedSaid = phraseKey(said);
      if (!normalizedSaid) continue;

      const existing = await db.listDocuments(dbId, colId, [
        Query.equal('userId', userId),
        Query.equal('language', language),
        Query.equal('normalizedSaid', normalizedSaid),
        Query.limit(1),
      ]);

      if (existing.total > 0) {
        const doc = existing.documents[0];
        await db.updateDocument(dbId, colId, doc.$id, {
          timesSeen: (doc.timesSeen ?? 1) + 1,
          lastSeenAt: now,
        });
      } else {
        await db.createDocument(
          dbId,
          colId,
          ID.unique(),
          {
            userId,
            said,
            natural,
            normalizedSaid,
            issueType: iss.issue || 'other',
            sourcePromptId,
            sourcePromptText: (promptText || '').slice(0, 512),
            sourceCategory: category || 'unknown',
            language,
            timesSeen: 1,
            timesCorrect: 0,
            lastSeenAt: now,
            nextDueAt: now, // due immediately; Phase 2c schedules real spacing
            status: 'learning',
          },
          // Document-level permissions so the owning user can read the item in
          // the Phrasings tab and update it during review (Phase 2b/2c).
          [
            Permission.read(Role.user(userId)),
            Permission.update(Role.user(userId)),
            Permission.delete(Role.user(userId)),
          ]
        );
      }
    }
  } catch (e) {
    log(`Phrasing capture skipped: ${e.message}`);
  }
}

// Dedup key: lowercase, strip punctuation, collapse whitespace. Unicode-aware
// so Spanish letters/accents survive (they carry meaning). NOT an LLM call —
// a plain normalized-string comparison, per the spec.
function normalizePhrase(s) {
  return (s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Phase 3 — robust dedup key. On top of normalizePhrase, drop leading/among
// articles (en + es) so "do a mistake" / "do the mistake" collapse to one item
// instead of counting as two separate slips. Deliberately conservative — real
// inflection/lemma merging needs a proper lemmatizer (deferred). Must match the
// client's phraseKey ([phrasingMemory.ts]) so both sides dedup identically.
const ARTICLES = new Set([
  'a', 'an', 'the',
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del',
]);
export function phraseKey(s) {
  const toks = normalizePhrase(s).split(' ').filter((w) => w && !ARTICLES.has(w));
  return toks.join(' ');
}

// Deterministic short id for the prompt a phrasing came from. The client sends
// promptText (there's no stable prompt id in the payload), so we hash the
// normalized text — the same prompt always yields the same slug.
function promptSlug(promptText) {
  const norm = normalizePhrase(promptText || '');
  if (!norm) return '';
  let h = 5381;
  for (let i = 0; i < norm.length; i++) h = ((h << 5) + h + norm.charCodeAt(i)) | 0;
  return `p_${(h >>> 0).toString(36)}`;
}

// --- Spaced repetition (drill-your-slippery-phrases verification) -----------
// Expanding review intervals (days) keyed by how many times the user has said
// the fix correctly in a row. Leitner-style.
const SPACED_INTERVALS_DAYS = [1, 3, 7, 16, 35, 90];
const addDaysISO = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

// Pure spaced-repetition transition — given the prior streak and whether this
// attempt passed, returns the next {timesCorrect, nextDueAt, status}. Exported
// for unit tests (no I/O).
export function computeReview(prevTimesCorrect, pass) {
  if (pass) {
    const timesCorrect = (prevTimesCorrect ?? 0) + 1;
    const idx = Math.min(timesCorrect - 1, SPACED_INTERVALS_DAYS.length - 1);
    const status = timesCorrect >= 5 ? 'owned' : timesCorrect >= 3 ? 'review' : 'learning';
    return { timesCorrect, nextDueAt: addDaysISO(SPACED_INTERVALS_DAYS[idx]), status };
  }
  return { timesCorrect: 0, nextDueAt: addDaysISO(1), status: 'learning' };
}

// How much of the TARGET phrasing the attempt actually reproduced (0..1), by
// word-bigram coverage: the fraction of the target's adjacent word pairs that
// appear in the attempt. This tolerates extra filler words ("um", "you know")
// but is strict about the word choice INSIDE the phrase — a single wrong word
// (e.g. "did a decision" for "made a decision") breaks its bigrams and fails,
// which is exactly the collocation error the drill exists to fix. Falls back to
// word presence for one-word targets.
export function phraseSimilarity(attempt, target) {
  const words = (s) => normalizePhrase(s).split(' ').filter(Boolean);
  const bigrams = (t) => t.slice(0, -1).map((w, i) => `${w} ${t[i + 1]}`);
  const at = words(attempt);
  const tt = words(target);
  if (at.length === 0 || tt.length === 0) return 0;
  if (tt.length === 1) return at.includes(tt[0]) ? 1 : 0;
  const attemptBigrams = new Set(bigrams(at));
  const targetBigrams = bigrams(tt);
  let hit = 0;
  for (const g of targetBigrams) if (attemptBigrams.has(g)) hit++;
  return hit / targetBigrams.length;
}

// Advance (pass) or reset (miss) a phrasing's spaced-repetition schedule after a
// verified drill attempt. Server owns scheduling so it can't be spoofed. Never
// throws (a DB hiccup mustn't fail the drill).
async function updatePhrasingReview({ req, phrasingId, pass, log }) {
  const dbId = process.env.PHRASING_DATABASE_ID;
  const colId = process.env.PHRASING_COLLECTION_ID;
  if (!dbId || !colId || !phrasingId) return;
  try {
    const { Client, Databases } = await import('node-appwrite');
    const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(apiKey);
    const db = new Databases(client);
    const doc = await db.getDocument(dbId, colId, phrasingId);
    const { timesCorrect, nextDueAt, status } = computeReview(doc.timesCorrect ?? 0, pass);
    await db.updateDocument(dbId, colId, phrasingId, {
      timesCorrect,
      nextDueAt,
      status,
      lastSeenAt: new Date().toISOString(),
    });
  } catch (e) {
    log(`Phrasing review update skipped: ${e.message}`);
  }
}

// Phrases Whisper commonly HALLUCINATES on silence/noise (its training data is
// full of YouTube outros). If the whole transcript is just one of these, it's
// almost certainly not real speech. Normalized (lowercase, no punctuation).
const HALLUCINATION_PHRASES = new Set([
  'you', 'thank you', 'thanks', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'subscribe', 'bye', 'bye bye', 'okay', 'ok', 'so',
  'gracias', 'gracias por ver', 'suscríbete', 'suscribete', 'hasta luego',
  'adiós', 'adios',
]);

function normalizeTranscript(t) {
  return (t || '')
    .toLowerCase()
    .replace(/[¡!¿?.,…]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Decide whether a Whisper result is really silence/noise rather than speech,
// using verbose_json's per-segment confidence plus a hallucination-phrase check.
function isNoSpeech(data, text) {
  const norm = normalizeTranscript(text);
  // Essentially empty (letters/digits only).
  if (norm.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return true;

  const segs = Array.isArray(data.segments) ? data.segments : [];
  if (segs.length === 0) {
    // Text but no segments is itself odd — reject if it's a known hallucination.
    return HALLUCINATION_PHRASES.has(norm);
  }

  // Duration-weighted mean of Whisper's own confidence signals.
  let dur = 0, nspSum = 0, lpSum = 0;
  for (const s of segs) {
    const d = Math.max((s.end ?? 0) - (s.start ?? 0), 0.1);
    dur += d;
    nspSum += (s.no_speech_prob ?? 0) * d;
    lpSum += (s.avg_logprob ?? 0) * d;
  }
  const meanNoSpeech = nspSum / dur; // 0..1, higher = more likely silence
  const meanLogProb = lpSum / dur;   // <0, more negative = less confident

  if (meanNoSpeech > 0.6) return true;        // Whisper itself thinks it's silence
  if (meanLogProb < -1.0) return true;         // very low confidence => noise/gibberish

  // A short, low-confidence utterance that exactly matches a stock hallucination.
  const wordCount = norm.split(' ').filter(Boolean).length;
  if (wordCount <= 3 && meanNoSpeech > 0.3 && HALLUCINATION_PHRASES.has(norm)) return true;

  return false;
}

async function transcribe(audioBuffer, mimeType, langCode = 'en') {
  const form = new FormData();
  form.append('file', new Blob([audioBuffer], { type: mimeType }), 'rep.m4a');
  form.append('model', 'whisper-1');
  // verbose_json exposes per-segment no_speech_prob / avg_logprob so we can tell
  // real speech from silence (Whisper hallucinates phrases on empty audio).
  form.append('response_format', 'verbose_json');
  // Deterministic decoding reduces hallucinated text on silence.
  form.append('temperature', '0');
  // Hint Whisper at the target language — helps short-clip accuracy.
  form.append('language', langCode);

  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
    body: form,
  });
  if (!r.ok) throw new Error(`Whisper ${r.status}: ${await r.text()}`);
  const data = await r.json();
  const text = data.text ?? '';
  return { text, noSpeech: isNoSpeech(data, text) };
}

// --- OpenAI fallback --------------------------------------------------
// All five Claude call sites below (rep grading, prompts, cheat sheet,
// converse, debrief) go through callStructured() so the fallback logic lives
// in exactly one place. Every JSON schema in this file already uses
// `additionalProperties: false` with every field in `required` — which is
// also what OpenAI's strict structured-output mode requires — so the SAME
// schema objects work unmodified against either provider; nothing below
// needed a schema rewrite.
//
// Optional env var: OPENAI_FALLBACK_MODEL (default 'gpt-4o-mini') — pick a
// model on your OpenAI account that supports `response_format: json_schema`
// with `strict: true`; verify this against your actual account before
// relying on it, since model availability varies by account/tier.

// Best-effort classifier for "Claude is unavailable" (rate-limited, out of
// credit, or an outage) vs. "our own request was malformed" — only the
// former should trigger a fallback, or a real bug in our own prompt/schema
// would get silently masked by always "succeeding" on OpenAI instead of
// surfacing the error like it does today.
function shouldFallbackToOpenAI(e) {
  const status = e?.status;
  if ([401, 403, 404, 429, 500, 502, 503, 529].includes(status)) return true;
  // Anthropic returns insufficient-credit as a 400 invalid_request_error with
  // this phrase in the message, not a dedicated status code, so it needs a
  // text check too.
  const msg = String(e?.message || '').toLowerCase();
  return msg.includes('credit balance') || msg.includes('quota') || msg.includes('overloaded');
}

// Raw REST call (no SDK dependency, matching how transcribe() above already
// talks to OpenAI) — Chat Completions with strict JSON-schema output.
async function callOpenAIStructured({ system, messages, schema, schemaName, maxTokens }) {
  const model = process.env.OPENAI_FALLBACK_MODEL || 'gpt-4o-mini';
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, ...messages],
      response_format: {
        type: 'json_schema',
        json_schema: { name: schemaName, schema, strict: true },
      },
    }),
  });
  if (!r.ok) throw new Error(`OpenAI fallback ${r.status}: ${await r.text()}`);
  const data = await r.json();
  const text = data.choices?.[0]?.message?.content ?? '';
  return JSON.parse(text);
}

// Try Claude first; on a qualifying failure, retry the SAME request (same
// system prompt, messages, and schema) against OpenAI. Logs which provider
// actually answered — a silent fallback could hide a Claude billing problem
// for weeks otherwise. Returns just the parsed object; callers' own
// try/catch (already in place for every action) still handles the case
// where BOTH providers fail, exactly as before this fallback existed.
async function callStructured({ model, effort = 'low', system, messages, schema, schemaName, maxTokens, action, log }) {
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  try {
    const message = await anthropic.messages.create({
      model,
      max_tokens: maxTokens,
      system,
      output_config: { effort, format: { type: 'json_schema', schema } },
      messages,
    });
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    return JSON.parse(text);
  } catch (e) {
    if (!shouldFallbackToOpenAI(e)) throw e;
    log(`[${action}] Claude unavailable (${e.status ?? 'no-status'} ${e.message}) — falling back to OpenAI`);
    return callOpenAIStructured({ system, messages, schema, schemaName, maxTokens });
  }
}

// Phase 3 — grading with memory. Give the grader the learner's recurring
// naturalness errors so it prioritizes chronic patterns and catches repeats,
// instead of grading each rep blind. `history` = [{said, better, issueType}].
export function gradingMemory(history) {
  const items = Array.isArray(history)
    ? history.filter((h) => h && typeof h.better === 'string' && h.better.trim()).slice(0, 6)
    : [];
  if (items.length === 0) return '';
  const list = items
    .map((h) => {
      const type = h.issueType && h.issueType !== 'other' ? ` (${String(h.issueType).replace(/_/g, ' ')})` : '';
      return `- "${h.said}" → "${h.better}"${type}`;
    })
    .join('\n');
  return `\n\nThis learner recurrently makes these naturalness errors:\n${list}\nWatch for these patterns specifically: if this response repeats one of them (or the same TYPE of error), include it in naturalness_issues — catching a recurring slip matters more than finding a new one. Never invent an issue that isn't actually there.`;
}

async function gradeRep({ transcript, mode, promptText, language, history, log }) {

  const userPrompt = [
    `Drill mode: ${mode === 'sentence_completion' ? 'Sentence Completion' : 'Speed Round'}`,
    `Prompt shown to the user: ${promptText ?? '(unknown)'}`,
    '',
    'Their spoken response (Whisper transcript):',
    `"""${transcript}"""`,
    gradingMemory(history),
  ].join('\n');

  // Naturalness/collocation judgment is subtler than the old classification —
  // medium effort improves it; still no extended thinking (latency).
  return callStructured({
    model: 'claude-sonnet-5',
    effort: 'medium',
    system: systemPromptFor(language),
    messages: [{ role: 'user', content: userPrompt }],
    schema: FEEDBACK_SCHEMA,
    schemaName: 'rep_feedback',
    maxTokens: 1024,
    action: 'rep',
    log,
  });
}

const PROMPTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    prompts: { type: 'array', items: { type: 'string' } },
  },
  required: ['prompts'],
};

const PROMPT_STYLES = {
  morning: `Generate {n} short, open-ended {lang} speaking warm-up prompts for a MORNING practice session.
- Conversational and light — the kind of question a friend might ask over coffee.
- Varied: mix opinions, personal reflection, plans for the day, and easy "what do you think" questions.
- Each answerable out loud in 30–45 seconds. Under ~12 words. No numbering.
- Avoid clichés like "tell me about yourself".`,
  curveball: `Generate {n} conversational "curveball" prompts that train someone to respond and steer a live conversation in {lang}.
- Each is a short thing SOMEONE SAYS TO the user that they must react to out loud — disagreement, a sudden topic change, a tricky question, a bold claim.
- Format each as: a quote of what the other person says, then "— respond." e.g. "Your boss says: 'I don't think you're ready for this.' — respond."
- Vary the social situations (work, friends, strangers, family). Realistic and a little challenging.
- Each answerable out loud in 20–40 seconds. No numbering.`,
  speed_round: `Generate {n} short, open-ended {lang} speaking prompts for a rapid fluency drill.
- Conversational questions that make someone speak naturally for 30–45 seconds.
- Varied: mix opinions, personal reflection, hypotheticals, and easy "what do you think" questions.
- Each under ~12 words. No numbering. Avoid clichés like "tell me about yourself".`,
  sentence_completion: `Generate {n} {lang} sentence-completion stems for a quick speaking drill.
- Each is the START of a sentence with a blank the user finishes OUT LOUD naturally.
- Use "___" for the blank. e.g. "The best part of my week was ___" or "I've been meaning to ___ but ___".
- Everyday, natural phrasing that trains real collocations. Vary the topics.
- Each completable out loud in ~20 seconds. No numbering.`,
};

// Generate a fresh, varied set of speaking prompts (morning or curveball style).
// Build the personalization block (Phase 2) that steers cues toward the
// phrasings/structures this learner keeps getting wrong — the "forcing
// function". `focus` (optional, from the client) = { phrases:[{natural,issueType}],
// errorTypes:[], weakCategory }. Returns '' when there's nothing to personalize,
// so a new user's cues stay fully generic.
export function focusDirective(focus, style, langName) {
  if (!focus || typeof focus !== 'object') return '';
  const phrases = Array.isArray(focus.phrases)
    ? focus.phrases.filter((p) => p && typeof p.natural === 'string' && p.natural.trim()).slice(0, 6)
    : [];
  if (phrases.length === 0) return '';
  const list = phrases
    .map((p) => {
      const type = p.issueType && p.issueType !== 'other' ? ` (${String(p.issueType).replace(/_/g, ' ')})` : '';
      return `- "${p.natural.trim()}"${type}`;
    })
    .join('\n');
  const forcing =
    style === 'sentence_completion'
      ? `Design some of the stems so that finishing them naturally pulls for these ${langName} phrasings/structures (set up the situation; let the learner supply the phrasing).`
      : `Steer about half of the prompts toward everyday situations where a natural answer would use these ${langName} phrasings/structures — do NOT quote them, just make the learner reach for them. Keep the other half varied and fresh.`;
  return `\n\nPERSONALIZE FOR THIS LEARNER. They are practising to make these correct phrasings automatic:\n${list}\n${forcing}\nNever say or hint that the prompts are personalized.`;
}

// Phase 5 — scale cue demand to the learner's tier. 'steady' is the long-standing
// default (no directive → unchanged behavior for callers that don't send one).
const DIFFICULTY_CUE_RULES = {
  easy: 'DIFFICULTY: keep these prompts easy — concrete, everyday, answerable in a sentence or two. Nothing abstract or argumentative.',
  stretch: 'DIFFICULTY: make these prompts demanding — abstract questions, opinions to defend, hypotheticals and trade-offs that require a longer, structured, nuanced answer.',
};
export function difficultyDirective(difficulty) {
  const rule = DIFFICULTY_CUE_RULES[difficulty];
  return rule ? `\n\n${rule}` : '';
}

async function suggestPrompts(count, style, language, log, focus, difficulty) {
  const lang = langOf(language);
  const n = Math.min(Math.max(count, 3), 10);
  const template = (PROMPT_STYLES[style] ?? PROMPT_STYLES.morning)
    .replace('{n}', String(n))
    .replace('{lang}', lang.name);
  // Be explicit so the prompts come back IN the target language.
  const langDirective = language === 'es' ? `\n\nWrite every prompt entirely in ${lang.name}.` : '';
  const focusBlock = focusDirective(focus, style, lang.name);
  const difficultyBlock = difficultyDirective(difficulty);
  // Cue generation is a light task — Haiku is much faster (snappier drill
  // start) and cheaper, with no quality loss for short speaking prompts.
  const parsed = await callStructured({
    model: 'claude-haiku-4-5-20251001',
    effort: 'low',
    system: `${template}${langDirective}${focusBlock}${difficultyBlock}\n\nReturn only the JSON.`,
    messages: [{ role: 'user', content: `Give me ${n} ${style} prompts in ${lang.name}.` }],
    schema: PROMPTS_SCHEMA,
    schemaName: 'practice_prompts',
    maxTokens: 700,
    action: 'suggest_prompts',
    log,
  });
  return Array.isArray(parsed.prompts) ? parsed.prompts.filter((p) => typeof p === 'string' && p.trim()) : [];
}

const CHEATSHEET_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    starters: { type: 'array', items: { type: 'string' } },
    followups: { type: 'array', items: { type: 'string' } },
    phrases: { type: 'array', items: { type: 'string' } },
  },
  required: ['starters', 'followups', 'phrases'],
};

// Live Conversation Prep: a cheat sheet tailored to the user's scenario.
async function suggestCheatsheet(scenario, language, log) {
  const lang = langOf(language);
  const langDirective =
    language === 'es' ? `\n\nWrite every starter, follow-up, and phrase entirely in ${lang.name}.` : '';
  const parsed = await callStructured({
    model: 'claude-sonnet-5',
    effort: 'low',
    system: `You prep a fluent ${lang.name} speaker for a real upcoming conversation. Given their scenario, produce a short, natural cheat sheet.

- starters: 5 natural things THEY can say to open or carry the conversation. Sound like a real person, not a textbook.
- followups: 5 good follow-up questions to ask the other person to keep it flowing.
- phrases: 3 handy natural phrases/expressions useful in this specific situation.

Everything must sound like how a native ${lang.name} speaker would actually phrase it. Keep each item one short line.${langDirective} Return only the JSON.`,
    messages: [{ role: 'user', content: `Scenario: ${scenario}` }],
    schema: CHEATSHEET_SCHEMA,
    schemaName: 'conversation_cheatsheet',
    maxTokens: 900,
    action: 'suggest_cheatsheet',
    log,
  });
  return {
    starters: Array.isArray(parsed.starters) ? parsed.starters : [],
    followups: Array.isArray(parsed.followups) ? parsed.followups : [],
    phrases: Array.isArray(parsed.phrases) ? parsed.phrases : [],
  };
}

const RESPONSE_HINT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    starter: { type: 'string' }, // a natural way to begin answering THIS prompt right now
    buy_second: { type: 'string' }, // a short stalling/bridging line, specific to this prompt
    hold_ground: { type: 'string' }, // a short assertive/pushback line, specific to this prompt
  },
  required: ['starter', 'buy_second', 'hold_ground'],
};

// "Need a line?" / Stuck Helper — a recovery line tailored to the EXACT prompt
// on screen (a speed-round cue, a curveball, or what the rehearsal partner
// just said), not a generic sentence starter. One shared action powers all
// three surfaces; each just uses whichever field(s) it needs. Cheap/fast
// (Haiku, low effort, short output) since this can fire once per rep.
async function suggestResponseHint(promptText, scenario, language, log) {
  const lang = langOf(language);
  const langDirective = language === 'es' ? `\n\nWrite all three lines entirely in ${lang.name}.` : '';
  const context = scenario && scenario !== promptText ? `\n\nOverall situation: ${scenario}` : '';
  const parsed = await callStructured({
    model: 'claude-haiku-4-5-20251001',
    effort: 'low',
    system: `You help a fluent ${lang.name} speaker who has to answer this out loud, live, with no time to plan:

"${promptText}"${context}

Give three SHORT, natural, ready-to-say lines a real person could actually use:
- starter: a natural way to begin answering THIS specific prompt right now.
- buy_second: a short, natural stalling/bridging line to buy a moment to think, appropriate to being asked exactly this.
- hold_ground: a short, natural assertive line that holds one's position or pushes back, appropriate to being asked exactly this.

Everything must sound like real spoken ${lang.name} — one short line each, no explanations.${langDirective} Return only the JSON.`,
    messages: [{ role: 'user', content: 'Give me the three lines.' }],
    schema: RESPONSE_HINT_SCHEMA,
    schemaName: 'response_hint',
    maxTokens: 300,
    action: 'suggest_response_hint',
    log,
  });
  return {
    starter: parsed.starter || '',
    buy_second: parsed.buy_second || '',
    hold_ground: parsed.hold_ground || '',
  };
}

const CONVERSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    reply: { type: 'string' }, // in-character line
    coach_note: { type: 'string' }, // "" unless a real naturalness issue
    better: { type: 'string' }, // "" unless coaching
    done: { type: 'boolean' }, // conversation reached a natural end
  },
  required: ['reply', 'coach_note', 'better', 'done'],
};

// One turn of the live rehearsal partner: transcribe the user's spoken reply,
// respond IN CHARACTER, and (only on a real naturalness issue) add a coach note.
// HOW HARD the AI partner plays the scene — genuinely changes their behavior
// (pushback, follow-ups), not just cosmetic. 'Realistic' is the long-standing
// default (matches the original converse() prompt) so callers that don't pass
// a difficulty (e.g. the text-based Rehearsal screen) see no behavior change.
const DIFFICULTY_RULES = {
  Easy: 'Make this easy for the learner: be warm and agreeable, ask simple, gentle questions, and avoid pushback, objections, or complications.',
  Realistic: 'Play this like a real, ordinary version of the scene: reasonable but not a pushover, normal follow-up questions, no manufactured conflict and no special favors.',
  Tough: 'Make this the hardest realistic version of the scene: skeptical, pushes back, raises objections, asks pointed follow-up questions — while staying plausible and in-character, never cartoonish or hostile.',
};

async function converse(scenario, history, audioBase64, language, difficulty, log) {
  const lang = langOf(language);
  const difficultyRule = DIFFICULTY_RULES[difficulty] || DIFFICULTY_RULES.Realistic;

  let userTranscript = '';
  if (audioBase64) {
    const buf = Buffer.from(audioBase64, 'base64');
    const t = await transcribe(buf, 'audio/m4a', lang.whisper);
    // Treat silence/hallucination as no reply so the partner asks them to repeat.
    userTranscript = t.noSpeech ? '' : t.text;
  }

  const messages = [];
  for (const h of history) {
    messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content: String(h.text || '') });
  }
  messages.push({
    role: 'user',
    content: audioBase64
      ? userTranscript || '(no audible reply)'
      : '(Start the conversation with your opening line.)',
  });

  const langRules =
    language === 'es'
      ? `\n\nLANGUAGE: Speak and reply IN ${lang.name}. Set "better" in ${lang.name}, but write "coach_note" in ENGLISH (the learner's UI language).`
      : '';

  const system = `You are role-playing the OTHER PERSON in this scenario, helping a fluent ${lang.name} learner rehearse a real upcoming conversation.

Scenario: ${scenario}

Each turn:
1) Reply IN CHARACTER as that person — natural, realistic, 1–2 sentences. Move the conversation forward; sometimes ask a question.
2) Quietly act as a naturalness coach. ONLY if the user's latest line had a real naturalness / word-pairing issue (collocation, preposition, literal translation, stiff phrasing — NOT grammar nitpicks), set coach_note to a short, friendly tip and better to the natural rephrase. If their ${lang.name} already sounded natural, set BOTH coach_note and better to "" — do not invent issues, stay out of the way.
3) Set done=true only once the conversation has reached a natural ending.

DIFFICULTY (how hard you play the scene): ${difficultyRule}

For your opening line, coach_note and better are "".${langRules}

Return only the JSON.`;

  const parsed = await callStructured({
    model: 'claude-sonnet-5',
    effort: 'low',
    system,
    messages,
    schema: CONVERSE_SCHEMA,
    schemaName: 'conversation_turn',
    maxTokens: 512,
    action: 'converse',
    log,
  });
  return {
    user_transcript: userTranscript,
    reply: parsed.reply || '',
    coach_note: parsed.coach_note || '',
    better: parsed.better || '',
    done: !!parsed.done,
  };
}

const DEBRIEF_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    naturalness_rating: { type: 'string', enum: ['natural', 'a_little_off', 'unnatural'] },
    moments: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          said: { type: 'string' },
          issue: { type: 'string' },
          better: { type: 'string' },
        },
        required: ['said', 'issue', 'better'],
      },
    },
    summary: { type: 'string' },
    encouragement: { type: 'string' },
  },
  required: ['naturalness_rating', 'moments', 'summary', 'encouragement'],
};

// End-of-rehearsal debrief — the naturalness engine aggregated over the user's
// whole conversation.
async function debriefConversation(scenario, userLines, language, log) {
  const lang = langOf(language);
  const numbered = userLines.map((l, i) => `${i + 1}. ${l}`).join('\n');
  const langRules =
    language === 'es'
      ? `\n\nLANGUAGE: "said" and "better" must be in ${lang.name}; write "issue", "summary", and "encouragement" in ENGLISH (the learner's UI language).`
      : '';
  const system = `You debrief a fluent ${lang.name} learner after a rehearsal conversation. Lens = NATURALNESS / word-choice (collocation, prepositions, literal translations, stiff/over-formal phrasing), NOT grammar.

Scenario: ${scenario}

Given the user's lines (numbered), produce:
- naturalness_rating: overall across the whole conversation.
- moments: the few most useful specific fixes — what they "said", the "issue" type, and a "better" native version. Empty array if everything was natural.
- summary: 1–2 sentences, honest, not over-flattering.
- encouragement: one specific, warm line.${langRules}

Return only the JSON.`;
  return callStructured({
    model: 'claude-sonnet-5',
    effort: 'medium',
    system,
    messages: [{ role: 'user', content: `The user's lines:\n${numbered || '(none)'}` }],
    schema: DEBRIEF_SCHEMA,
    schemaName: 'rehearsal_debrief',
    maxTokens: 1024,
    action: 'debrief',
    log,
  });
}

// Rough per-action cost estimate (USD) for the global daily budget. Whisper is
// cheap; Sonnet output dominates. These are deliberately a touch conservative —
// the goal is a spend ceiling, not exact accounting.
const ACTION_COST = {
  rep: 0.02, // Whisper + Sonnet grade
  converse: 0.012, // Whisper + Sonnet (low) per turn
  debrief: 0.015, // Sonnet (medium)
  suggest_cheatsheet: 0.012,
  suggest_prompts: 0.008,
  suggest_response_hint: 0.005, // Haiku, short output — can fire once per rep
  mint_live_token: 0.001, // no AI cost — just anti-abuse accounting for room minting
  grade_phrase: 0.006, // Whisper only — verifies a spoken fix in phrase drills
};

const GLOBAL_KEY = '__global__';

// Per-user daily ceilings. Pro users get a generous fair-use cap (so a cheap
// annual sub can't run at a loss); the small free numbers mostly cover the free
// onboarding demo rep. Actions not listed have no per-user cap (only the global
// budget). Counted in a per-(user, action) row keyed `${userId}#${action}`.
function perUserLimit(action, subscribed) {
  if (subscribed) {
    if (action === 'rep') return Number(process.env.FAIR_USE_REPS_PER_DAY ?? 25);
    if (action === 'converse') return Number(process.env.FAIR_USE_CONVERSE_PER_DAY ?? 20);
    if (action === 'mint_live_token') return 40;
    if (action === 'suggest_response_hint') return 60;
    if (action === 'grade_phrase') return 120;
    return null;
  }
  if (action === 'rep') return Number(process.env.FREE_REPS_PER_DAY ?? 5);
  if (action === 'converse') return 6;
  if (action === 'mint_live_token') return 10;
  if (action === 'suggest_response_hint') return 15;
  if (action === 'grade_phrase') return 20;
  return null;
}

async function findUsageDoc(db, dbId, colId, Query, userId, day) {
  const r = await db.listDocuments(dbId, colId, [
    Query.equal('userId', userId),
    Query.equal('day', day),
    Query.limit(1),
  ]);
  return r.total > 0 ? r.documents[0] : null;
}

// Server-side cost guard (authoritative; the client cap is bypassable). Counts
// BEFORE any paid Whisper/Claude call so it actually bounds spend. Enforces:
//   1. a global daily budget across ALL users + actions (the launch safety net),
//   2. a per-user daily graded-rep cap (rep action, free users only).
// No-ops (allows everything) unless the usage DB/collection envs are configured.
// Returns `charged: true` only when it actually incremented the per-user/global
// counters THIS call — callers use that (not just `limited`) to decide whether
// refundUsage() has anything to undo if the attempt turns out to be wasted.
async function usageGuard({ req, userId, action, subscribed, log }) {
  const dbId = process.env.USAGE_DATABASE_ID;
  const colId = process.env.USAGE_COLLECTION_ID;
  if (!dbId || !colId) return { limited: false, charged: false };

  try {
    const { Client, Databases, ID, Query } = await import('node-appwrite');
    const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(apiKey);
    const db = new Databases(client);
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    const budget = Number(process.env.GLOBAL_DAILY_BUDGET_USD ?? 25);
    const cost = ACTION_COST[action] ?? 0.02;

    // 1. Global daily budget (covers every user and action).
    const g = await findUsageDoc(db, dbId, colId, Query, GLOBAL_KEY, today);
    const spent = g?.cost ?? 0;
    if (spent >= budget) return { limited: true, charged: false };

    // 2. Per-user daily cap (rep + rehearsal; free vs Pro fair-use limits).
    const limit = userId ? perUserLimit(action, subscribed) : null;
    if (limit != null) {
      const key = `${userId}#${action}`;
      const u = await findUsageDoc(db, dbId, colId, Query, key, today);
      if ((u?.count ?? 0) >= limit) return { limited: true, charged: false };
      if (u) await db.updateDocument(dbId, colId, u.$id, { count: u.count + 1 });
      else await db.createDocument(dbId, colId, ID.unique(), { userId: key, day: today, count: 1, cost: 0 });
    }

    // 3. Charge the global budget (pre-charge the estimate for this call).
    if (g) await db.updateDocument(dbId, colId, g.$id, { cost: spent + cost });
    else
      await db.createDocument(dbId, colId, ID.unique(), {
        userId: GLOBAL_KEY,
        day: today,
        count: 0,
        cost,
      });

    return { limited: false, charged: true };
  } catch (e) {
    log(`Usage guard skipped: ${e.message}`);
    return { limited: false, charged: false }; // never block on a guard failure
  }
}

// Undo a usageGuard() charge when the attempt produced nothing usable (a
// no_speech clip or a hard transcription failure) — mirrors usageGuard's own
// per-user + global bookkeeping so a wasted attempt doesn't cost a real rep.
// Callers must only invoke this when the matching usageGuard() call returned
// `charged: true`, so it never touches counters it didn't itself increment.
async function refundUsage({ req, userId, action, log }) {
  const dbId = process.env.USAGE_DATABASE_ID;
  const colId = process.env.USAGE_COLLECTION_ID;
  if (!dbId || !colId) return;

  try {
    const { Client, Databases, Query } = await import('node-appwrite');
    const apiKey = req.headers['x-appwrite-key'] ?? process.env.APPWRITE_API_KEY;
    const client = new Client()
      .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT)
      .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
      .setKey(apiKey);
    const db = new Databases(client);
    const today = new Date().toISOString().slice(0, 10);
    const cost = ACTION_COST[action] ?? 0.02;

    if (userId) {
      const key = `${userId}#${action}`;
      const u = await findUsageDoc(db, dbId, colId, Query, key, today);
      if (u && u.count > 0) await db.updateDocument(dbId, colId, u.$id, { count: u.count - 1 });
    }

    const g = await findUsageDoc(db, dbId, colId, Query, GLOBAL_KEY, today);
    if (g) await db.updateDocument(dbId, colId, g.$id, { cost: Math.max(0, (g.cost ?? 0) - cost) });
  } catch (e) {
    log(`Usage refund skipped: ${e.message}`);
  }
}
