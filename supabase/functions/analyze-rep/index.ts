// deno-lint-ignore-file no-explicit-any
// Supabase Edge Function: analyze-rep.
// Receives a rep's audio (base64) → transcribes with Whisper → grades naturalness
// with Claude (OpenAI fallback) → returns structured feedback. Also powers prompt
// generation, the stuck-helper hint, live rehearsal (converse/debrief), and the
// phrase-drill grader. The authenticated user comes from the JWT; DB access uses
// the service-role key. (Apple sign-in is handled by Supabase Auth now — the old
// apple_session action is gone.)
import Anthropic from 'npm:@anthropic-ai/sdk@0.105.0';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { FEEDBACK_SCHEMA, systemPromptFor } from './schema.ts';

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false } }
);

const log = (m: string) => console.log(m);

const LANGS: Record<string, { name: string; whisper: string }> = {
  en: { name: 'English', whisper: 'en' },
  es: { name: 'Spanish', whisper: 'es' },
};
const langOf = (code: string) => LANGS[code] || LANGS.en;
const langCode = (code: string) => (LANGS[code] ? code : 'en');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (obj: unknown) =>
  new Response(JSON.stringify(obj), { headers: { ...CORS, 'Content-Type': 'application/json' } });

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// --- Dedup / spaced repetition ---------------------------------------------
function normalizePhrase(s: string) {
  return (s || '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}
const ARTICLES = new Set([
  'a', 'an', 'the', 'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'lo', 'al', 'del',
]);
function phraseKey(s: string) {
  return normalizePhrase(s).split(' ').filter((w) => w && !ARTICLES.has(w)).join(' ');
}

const SPACED_INTERVALS_DAYS = [1, 3, 7, 16, 35, 90];
const addDaysISO = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
function computeReview(prevTimesCorrect: number, pass: boolean) {
  if (pass) {
    const timesCorrect = (prevTimesCorrect ?? 0) + 1;
    const idx = Math.min(timesCorrect - 1, SPACED_INTERVALS_DAYS.length - 1);
    const status = timesCorrect >= 5 ? 'owned' : timesCorrect >= 3 ? 'review' : 'learning';
    return { timesCorrect, nextDueAt: addDaysISO(SPACED_INTERVALS_DAYS[idx]), status };
  }
  return { timesCorrect: 0, nextDueAt: addDaysISO(1), status: 'learning' };
}
function phraseSimilarity(attempt: string, target: string) {
  const words = (s: string) => normalizePhrase(s).split(' ').filter(Boolean);
  const bigrams = (t: string[]) => t.slice(0, -1).map((w, i) => `${w} ${t[i + 1]}`);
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

// --- Whisper transcription + silence detection -----------------------------
const HALLUCINATION_PHRASES = new Set([
  'you', 'thank you', 'thanks', 'thanks for watching', 'thank you for watching',
  'please subscribe', 'subscribe', 'bye', 'bye bye', 'okay', 'ok', 'so',
  'gracias', 'gracias por ver', 'suscríbete', 'suscribete', 'hasta luego', 'adiós', 'adios',
]);
function normalizeTranscript(t: string) {
  return (t || '').toLowerCase().replace(/[¡!¿?.,…]/g, '').replace(/\s+/g, ' ').trim();
}
function isNoSpeech(data: any, text: string) {
  const norm = normalizeTranscript(text);
  if (norm.replace(/[^\p{L}\p{N}]/gu, '').length < 2) return true;
  const segs = Array.isArray(data.segments) ? data.segments : [];
  if (segs.length === 0) return HALLUCINATION_PHRASES.has(norm);
  let dur = 0, nspSum = 0, lpSum = 0;
  for (const s of segs) {
    const d = Math.max((s.end ?? 0) - (s.start ?? 0), 0.1);
    dur += d;
    nspSum += (s.no_speech_prob ?? 0) * d;
    lpSum += (s.avg_logprob ?? 0) * d;
  }
  const meanNoSpeech = nspSum / dur;
  const meanLogProb = lpSum / dur;
  if (meanNoSpeech > 0.6) return true;
  if (meanLogProb < -1.0) return true;
  const wordCount = norm.split(' ').filter(Boolean).length;
  if (wordCount <= 3 && meanNoSpeech > 0.3 && HALLUCINATION_PHRASES.has(norm)) return true;
  return false;
}
async function transcribe(audioBytes: Uint8Array, mimeType: string, lc = 'en') {
  const form = new FormData();
  form.append('file', new Blob([audioBytes], { type: mimeType }), 'rep.m4a');
  form.append('model', 'whisper-1');
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  form.append('language', lc);
  const r = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` },
    body: form,
  });
  if (!r.ok) throw new Error(`Whisper ${r.status}: ${await r.text()}`);
  const data = await r.json();
  const text = data.text ?? '';
  return { text, noSpeech: isNoSpeech(data, text) };
}

// --- Claude with OpenAI fallback -------------------------------------------
function shouldFallbackToOpenAI(e: any) {
  const status = e?.status;
  if ([401, 403, 404, 429, 500, 502, 503, 529].includes(status)) return true;
  const msg = String(e?.message || '').toLowerCase();
  return msg.includes('credit balance') || msg.includes('quota') || msg.includes('overloaded');
}
async function callOpenAIStructured(
  { system, messages, schema, schemaName, maxTokens }:
  { system: string; messages: any[]; schema: any; schemaName: string; maxTokens: number }
) {
  const model = Deno.env.get('OPENAI_FALLBACK_MODEL') || 'gpt-4o-mini';
  const r = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      messages: [{ role: 'system', content: system }, ...messages],
      response_format: { type: 'json_schema', json_schema: { name: schemaName, schema, strict: true } },
    }),
  });
  if (!r.ok) throw new Error(`OpenAI fallback ${r.status}: ${await r.text()}`);
  const data = await r.json();
  return JSON.parse(data.choices?.[0]?.message?.content ?? '{}');
}
async function callStructured(
  { model, effort = 'low', system, messages, schema, schemaName, maxTokens, action }:
  { model: string; effort?: string; system: string; messages: any[]; schema: any; schemaName: string; maxTokens: number; action: string }
): Promise<any> {
  const anthropic = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') });
  try {
    const message: any = await (anthropic as any).messages.create({
      model,
      max_tokens: maxTokens,
      system,
      output_config: { effort, format: { type: 'json_schema', schema } },
      messages,
    });
    const text = message.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join('');
    return JSON.parse(text);
  } catch (e: any) {
    if (!shouldFallbackToOpenAI(e)) throw e;
    log(`[${action}] Claude unavailable (${e.status ?? 'no-status'} ${e.message}) — falling back to OpenAI`);
    return callOpenAIStructured({ system, messages, schema, schemaName, maxTokens });
  }
}

// --- Grading (rep) ----------------------------------------------------------
function gradingMemory(history: any[]) {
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
const ACCENT_NORM: Record<string, string> = {
  'en-US': 'American English', 'en-GB': 'British English', 'en-AU': 'Australian English',
  'es-419': 'Latin American Spanish', 'es-ES': 'Castilian (Spain) Spanish',
};
function accentDirective(accent: string) {
  const norm = ACCENT_NORM[accent];
  return norm ? `\n\nJudge naturalness against ${norm} norms (dialect-appropriate word choice).` : '';
}
async function gradeRep(
  { transcript, mode, promptText, language, history, accent }:
  { transcript: string; mode: string; promptText?: string; language?: string; history?: any[]; accent?: string }
) {
  const userPrompt = [
    `Drill mode: ${mode === 'sentence_completion' ? 'Sentence Completion' : 'Speed Round'}`,
    `Prompt shown to the user: ${promptText ?? '(unknown)'}`,
    '',
    'Their spoken response (Whisper transcript):',
    `"""${transcript}"""`,
    gradingMemory(history ?? []),
    accentDirective(accent ?? ''),
  ].join('\n');
  return callStructured({
    model: 'claude-sonnet-5',
    effort: 'medium',
    system: systemPromptFor(language ?? 'en'),
    messages: [{ role: 'user', content: userPrompt }],
    schema: FEEDBACK_SCHEMA,
    schemaName: 'rep_feedback',
    maxTokens: 1024,
    action: 'rep',
  });
}

// --- Prompt generation ------------------------------------------------------
const PROMPTS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: { prompts: { type: 'array', items: { type: 'string' } } },
  required: ['prompts'],
};
const PROMPT_STYLES: Record<string, string> = {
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
function focusDirective(focus: any, style: string, langName: string) {
  if (!focus || typeof focus !== 'object') return '';
  const phrases = Array.isArray(focus.phrases)
    ? focus.phrases.filter((p: any) => p && typeof p.natural === 'string' && p.natural.trim()).slice(0, 6)
    : [];
  const themes = Array.isArray(focus.themes)
    ? focus.themes.filter((t: any) => typeof t === 'string' && t.trim()).slice(0, 4)
    : [];
  if (phrases.length === 0 && themes.length === 0) return '';
  let block = '';
  if (phrases.length > 0) {
    const list = phrases
      .map((p: any) => {
        const type = p.issueType && p.issueType !== 'other' ? ` (${String(p.issueType).replace(/_/g, ' ')})` : '';
        return `- "${p.natural.trim()}"${type}`;
      })
      .join('\n');
    const forcing =
      style === 'sentence_completion'
        ? `Design some of the stems so that finishing them naturally pulls for these ${langName} phrasings/structures (set up the situation; let the learner supply the phrasing).`
        : `Steer about half of the prompts toward everyday situations where a natural answer would use these ${langName} phrasings/structures — do NOT quote them, just make the learner reach for them. Keep the other half varied and fresh.`;
    block += `\n\nPERSONALIZE FOR THIS LEARNER. They are practising to make these correct phrasings automatic:\n${list}\n${forcing}`;
  }
  if (themes.length > 0) {
    block += `\n\nLean the situations toward these areas the learner cares about: ${themes.join('; ')}. Keep it natural, not forced.`;
  }
  return `${block}\nNever say or hint that the prompts are personalized.`;
}
const CATEGORY_CUE_RULES: Record<string, string> = {
  opinion: 'Bias these prompts toward opinion questions where the learner must take and defend a position.',
  personal: "Bias these prompts toward questions about the learner's own life, experiences, and stories.",
  abstract: 'Bias these prompts toward open-ended, hypothetical, or abstract questions that require improvising.',
};
function categoryDirective(category: string) {
  const rule = CATEGORY_CUE_RULES[category];
  return rule ? `\n\n${rule}` : '';
}
const DIFFICULTY_CUE_RULES: Record<string, string> = {
  easy: 'DIFFICULTY: keep these prompts easy — concrete, everyday, answerable in a sentence or two. Nothing abstract or argumentative.',
  stretch: 'DIFFICULTY: make these prompts demanding — abstract questions, opinions to defend, hypotheticals and trade-offs that require a longer, structured, nuanced answer.',
};
function difficultyDirective(difficulty: string) {
  const rule = DIFFICULTY_CUE_RULES[difficulty];
  return rule ? `\n\n${rule}` : '';
}
async function suggestPrompts(
  count: number, style: string, language: string, focus: any, difficulty: string, category: string
) {
  const lang = langOf(language);
  const n = Math.min(Math.max(count, 3), 10);
  const template = (PROMPT_STYLES[style] ?? PROMPT_STYLES.morning)
    .replace('{n}', String(n))
    .replace('{lang}', lang.name);
  const langDirective = language === 'es' ? `\n\nWrite every prompt entirely in ${lang.name}.` : '';
  const parsed = await callStructured({
    model: 'claude-haiku-4-5-20251001',
    effort: 'low',
    system: `${template}${langDirective}${focusDirective(focus, style, lang.name)}${difficultyDirective(difficulty)}${categoryDirective(category)}\n\nReturn only the JSON.`,
    messages: [{ role: 'user', content: `Give me ${n} ${style} prompts in ${lang.name}.` }],
    schema: PROMPTS_SCHEMA,
    schemaName: 'practice_prompts',
    maxTokens: 700,
    action: 'suggest_prompts',
  });
  return Array.isArray(parsed.prompts) ? parsed.prompts.filter((p: any) => typeof p === 'string' && p.trim()) : [];
}

// --- Stuck helper -----------------------------------------------------------
const RESPONSE_HINT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    starter: { type: 'string' },
    buy_second: { type: 'string' },
    hold_ground: { type: 'string' },
  },
  required: ['starter', 'buy_second', 'hold_ground'],
};
async function suggestResponseHint(promptText: string, scenario: string, language: string) {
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
  });
  return { starter: parsed.starter || '', buy_second: parsed.buy_second || '', hold_ground: parsed.hold_ground || '' };
}

// --- Live rehearsal ---------------------------------------------------------
const CONVERSE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    reply: { type: 'string' },
    coach_note: { type: 'string' },
    better: { type: 'string' },
    done: { type: 'boolean' },
  },
  required: ['reply', 'coach_note', 'better', 'done'],
};
const DIFFICULTY_RULES: Record<string, string> = {
  Easy: 'Make this easy for the learner: be warm and agreeable, ask simple, gentle questions, and avoid pushback, objections, or complications.',
  Realistic: 'Play this like a real, ordinary version of the scene: reasonable but not a pushover, normal follow-up questions, no manufactured conflict and no special favors.',
  Tough: 'Make this the hardest realistic version of the scene: skeptical, pushes back, raises objections, asks pointed follow-up questions — while staying plausible and in-character, never cartoonish or hostile.',
};
async function converse(scenario: string, history: any[], audioBase64: string | null, language: string, difficulty: string) {
  const lang = langOf(language);
  const difficultyRule = DIFFICULTY_RULES[difficulty] || DIFFICULTY_RULES.Realistic;
  let userTranscript = '';
  if (audioBase64) {
    const t = await transcribe(b64ToBytes(audioBase64), 'audio/m4a', lang.whisper);
    userTranscript = t.noSpeech ? '' : t.text;
  }
  const messages: any[] = [];
  for (const h of history) {
    messages.push({ role: h.role === 'user' ? 'user' : 'assistant', content: String(h.text || '') });
  }
  messages.push({
    role: 'user',
    content: audioBase64 ? userTranscript || '(no audible reply)' : '(Start the conversation with your opening line.)',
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
    model: 'claude-sonnet-5', effort: 'low', system, messages,
    schema: CONVERSE_SCHEMA, schemaName: 'conversation_turn', maxTokens: 512, action: 'converse',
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
        properties: { said: { type: 'string' }, issue: { type: 'string' }, better: { type: 'string' } },
        required: ['said', 'issue', 'better'],
      },
    },
    summary: { type: 'string' },
    encouragement: { type: 'string' },
  },
  required: ['naturalness_rating', 'moments', 'summary', 'encouragement'],
};
async function debriefConversation(scenario: string, userLines: string[], language: string) {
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
    model: 'claude-sonnet-5', effort: 'medium', system,
    messages: [{ role: 'user', content: `The user's lines:\n${numbered || '(none)'}` }],
    schema: DEBRIEF_SCHEMA, schemaName: 'rehearsal_debrief', maxTokens: 1024, action: 'debrief',
  });
}

// --- Cost guard (Postgres) --------------------------------------------------
const ACTION_COST: Record<string, number> = {
  rep: 0.02, converse: 0.012, debrief: 0.015,
  suggest_prompts: 0.008, suggest_response_hint: 0.005, grade_phrase: 0.006,
};
function perUserLimit(action: string, subscribed: boolean): number | null {
  if (subscribed) {
    if (action === 'rep') return Number(Deno.env.get('FAIR_USE_REPS_PER_DAY') ?? 25);
    if (action === 'converse') return Number(Deno.env.get('FAIR_USE_CONVERSE_PER_DAY') ?? 20);
    if (action === 'suggest_response_hint') return 60;
    if (action === 'grade_phrase') return 120;
    return null;
  }
  // Free tier: 5/day per action; live rehearsal (converse) is Pro-only → 0.
  if (action === 'rep') return Number(Deno.env.get('FREE_REPS_PER_DAY') ?? 5);
  if (action === 'converse') return 0;
  if (action === 'suggest_response_hint') return 5;
  if (action === 'grade_phrase') return 5;
  return null;
}
const today = () => new Date().toISOString().slice(0, 10);

async function usageGuard(action: string, userId: string | null, subscribed: boolean) {
  try {
    const day = today();
    const budget = Number(Deno.env.get('GLOBAL_DAILY_BUDGET_USD') ?? 25);
    const cost = ACTION_COST[action] ?? 0.02;
    const { data: g } = await admin.from('usage_global').select('cost').eq('day', day).maybeSingle();
    const spent = g?.cost ?? 0;
    if (spent >= budget) return { limited: true, charged: false };
    const limit = userId ? perUserLimit(action, subscribed) : null;
    if (limit != null) {
      const { data: u } = await admin.from('usage').select('count')
        .eq('user_id', userId).eq('action', action).eq('day', day).maybeSingle();
      if ((u?.count ?? 0) >= limit) return { limited: true, charged: false };
      await admin.rpc('bump_usage', { p_user: userId, p_action: action, p_day: day, p_cost: 0 });
    }
    await admin.from('usage_global').upsert({ day, cost: spent + cost });
    return { limited: false, charged: true };
  } catch (e: any) {
    log(`usage guard skipped: ${e.message}`);
    return { limited: false, charged: false };
  }
}
async function refundUsage(action: string, userId: string | null) {
  try {
    const day = today();
    const cost = ACTION_COST[action] ?? 0.02;
    if (userId) {
      const { data: u } = await admin.from('usage').select('count')
        .eq('user_id', userId).eq('action', action).eq('day', day).maybeSingle();
      if (u && u.count > 0) {
        await admin.from('usage').update({ count: u.count - 1 })
          .eq('user_id', userId).eq('action', action).eq('day', day);
      }
    }
    const { data: g } = await admin.from('usage_global').select('cost').eq('day', day).maybeSingle();
    if (g) await admin.from('usage_global').update({ cost: Math.max(0, g.cost - cost) }).eq('day', day);
  } catch { /* best-effort */ }
}

// --- Phrasing capture + review (Postgres) ----------------------------------
async function recordPhrasingItems(
  { userId, language, issues }: { userId: string | null; language: string; issues: any[] }
) {
  if (Deno.env.get('PHRASING_CAPTURE_ENABLED') === 'false') return; // ON by default
  if (!userId) return;
  const now = new Date().toISOString();
  try {
    for (const iss of issues) {
      const said = (iss.said || '').trim();
      const natural = (iss.better || '').trim();
      if (!said || !natural) continue;
      const key = phraseKey(said);
      if (!key) continue;
      const { data: existing } = await admin.from('phrasings').select('id,times_seen')
        .eq('user_id', userId).eq('language', language).eq('phrase_key', key).maybeSingle();
      if (existing) {
        await admin.from('phrasings')
          .update({ times_seen: (existing.times_seen ?? 1) + 1, last_seen_at: now })
          .eq('id', existing.id);
      } else {
        await admin.from('phrasings').insert({
          user_id: userId,
          language,
          said,
          natural_phrasing: natural,
          issue_type: iss.issue || 'other',
          phrase_key: key,
          times_seen: 1,
          times_correct: 0,
          box: 0,
          status: 'learning',
          next_due_at: now,
          last_seen_at: now,
        });
      }
    }
  } catch (e: any) {
    log(`Phrasing capture skipped: ${e.message}`);
  }
}
async function updatePhrasingReview(phrasingId: string | undefined, pass: boolean) {
  if (!phrasingId) return;
  try {
    const { data: doc } = await admin.from('phrasings').select('times_correct').eq('id', phrasingId).maybeSingle();
    if (!doc) return;
    const { timesCorrect, nextDueAt, status } = computeReview(doc.times_correct ?? 0, pass);
    await admin.from('phrasings').update({
      times_correct: timesCorrect, next_due_at: nextDueAt, status, last_seen_at: new Date().toISOString(),
    }).eq('id', phrasingId);
  } catch (e: any) {
    log(`Phrasing review update skipped: ${e.message}`);
  }
}

async function getUserId(req: Request): Promise<string | null> {
  const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  try {
    const { data } = await admin.auth.getUser(jwt);
    return data.user?.id ?? null;
  } catch {
    return null;
  }
}

// --- HTTP handler -----------------------------------------------------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return json({ status: 'error', message: 'Invalid request body.' });
  }

  const userId = await getUserId(req);
  const subscribed = !!body.subscribed;
  const action = body.action;

  try {
    if (action === 'suggest_prompts') {
      const guard = await usageGuard('suggest_prompts', userId, subscribed);
      if (guard.limited) return json({ status: 'error', message: 'Daily limit reached.' });
      const prompts = await suggestPrompts(
        body.count || 6, body.style || 'morning', body.language, body.focus, body.difficulty, body.category
      );
      return json({ status: 'ok', prompts });
    }

    if (action === 'suggest_response_hint') {
      const guard = await usageGuard('suggest_response_hint', userId, subscribed);
      if (guard.limited) return json({ status: 'error', message: 'Daily limit reached.' });
      const hint = await suggestResponseHint(body.promptText || '', body.scenario, body.language);
      return json({ status: 'ok', ...hint });
    }

    if (action === 'converse') {
      const guard = await usageGuard('converse', userId, subscribed);
      if (guard.limited) return json({ status: 'error', message: 'Daily limit reached.' });
      const result = await converse(
        body.scenario || 'a casual conversation',
        Array.isArray(body.history) ? body.history : [],
        body.audioBase64 || null,
        body.language,
        body.difficulty
      );
      return json({ status: 'ok', ...result });
    }

    if (action === 'debrief_conversation') {
      const guard = await usageGuard('debrief', userId, subscribed);
      if (guard.limited) return json({ status: 'error', message: 'Daily limit reached.' });
      const debrief = await debriefConversation(
        body.scenario || '', Array.isArray(body.userLines) ? body.userLines : [], body.language
      );
      return json({ status: 'ok', ...debrief });
    }

    if (action === 'grade_phrase') {
      if (!body.audioBase64 || !body.target) {
        return json({ status: 'error', message: 'Missing audio or target.' });
      }
      const gpLang = langOf(body.language);
      const guard = await usageGuard('grade_phrase', userId, subscribed);
      if (guard.limited) return json({ status: 'rep_limit' });
      try {
        const t = await transcribe(b64ToBytes(body.audioBase64), body.mimeType || 'audio/m4a', gpLang.whisper);
        if (t.noSpeech) {
          if (guard.charged) await refundUsage('grade_phrase', userId);
          return json({ status: 'no_speech' });
        }
        const closeness = phraseSimilarity(t.text, body.target);
        const pass = closeness >= 0.6;
        if (body.phrasingId && userId) await updatePhrasingReview(body.phrasingId, pass);
        return json({ status: 'ok', transcript: t.text, pass, closeness });
      } catch (e: any) {
        if (guard.charged) await refundUsage('grade_phrase', userId);
        log(`Grade phrase failed: ${e.message}`);
        return json({ status: 'error', message: 'Could not grade the phrase.' });
      }
    }

    // --- Default: grade a rep ---
    if (!body.audioBase64) return json({ status: 'error', message: 'Missing audio.' });
    const lang = langOf(body.language);
    const repGuard = await usageGuard('rep', userId, subscribed);
    if (repGuard.limited) return json({ status: 'rep_limit' });

    let transcription;
    try {
      transcription = await transcribe(b64ToBytes(body.audioBase64), body.mimeType || 'audio/m4a', lang.whisper);
    } catch (e: any) {
      log(`Whisper failed: ${e.message}`);
      if (repGuard.charged) await refundUsage('rep', userId);
      return json({ status: 'error', message: 'Transcription failed.' });
    }
    if (transcription.noSpeech) {
      if (repGuard.charged) await refundUsage('rep', userId);
      return json({ status: 'no_speech' });
    }
    const transcript = transcription.text;

    let feedback: any = null;
    try {
      feedback = await gradeRep({
        transcript, mode: body.mode, promptText: body.promptText,
        language: body.language, history: body.history, accent: body.accent,
      });
    } catch (e: any) {
      log(`Claude failed: ${e.message}`);
    }

    if (feedback?.naturalness_issues?.length) {
      await recordPhrasingItems({ userId, language: langCode(body.language), issues: feedback.naturalness_issues });
    }

    return json({ status: 'ok', transcript, feedback });
  } catch (e: any) {
    log(`analyze-rep error: ${e.message}`);
    return json({ status: 'error', message: 'Something went wrong.' });
  }
});
