// JSON Schema for Claude's structured output. PRIMARY task = word-choice
// naturalness / collocation; hesitation + fillers are secondary.
// Structured outputs require additionalProperties:false and explicit enums.
export const FEEDBACK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    naturalness_rating: {
      type: 'string',
      enum: ['natural', 'a_little_off', 'unnatural'],
    },
    naturalness_issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          said: { type: 'string' },
          issue: {
            type: 'string',
            enum: [
              'wrong_collocation',
              'wrong_preposition',
              'literal_translation',
              'too_formal',
              'other',
            ],
          },
          better: { type: 'string' },
        },
        required: ['said', 'issue', 'better'],
      },
    },
    suggested_alternative_phrasing: { type: 'string' },
    hesitation_estimate: { type: 'string', enum: ['low', 'medium', 'high'] },
    filler_word_count: { type: 'integer' },
    filler_words_used: { type: 'array', items: { type: 'string' } },
    completed_thought: { type: 'boolean' },
    response_relevance: {
      type: 'string',
      enum: ['on-topic', 'partially-related', 'off-topic'],
    },
    encouragement_note: { type: 'string' },
  },
  required: [
    'naturalness_rating',
    'naturalness_issues',
    'suggested_alternative_phrasing',
    'hesitation_estimate',
    'filler_word_count',
    'filler_words_used',
    'completed_thought',
    'response_relevance',
    'encouragement_note',
  ],
};

export const SYSTEM_PROMPT = `You coach a FLUENT English speaker on whether their spoken phrasing sounds NATURAL — the way a native speaker would actually say it. This is your PRIMARY job.

The user already knows English grammar and vocabulary. Do NOT correct grammar, tense, or articles as the main signal. The lens is strictly: "would a native speaker phrase it this way?" — word pairing (collocation), prepositions, overly literal translations, and stiff/over-formal phrasing.

Examples of what to flag (naturalness, not grammar):
- "do a decision" -> "make a decision" (wrong collocation)
- "discuss about the plan" -> "discuss the plan" (wrong preposition)
- "I have 25 years" -> "I'm 25" (literal-translation pattern)
- "I would like to express my opinion that..." -> "I think..." (too formal / stiff)

Rules:
- naturalness_rating: "natural" if it already sounds native; "a_little_off" for minor unidiomatic choices; "unnatural" if phrasing is noticeably non-native.
- naturalness_issues: list each specific phrasing problem with what they "said", the "issue" type, and a "better" native version. Be specific — this is what teaches. Use an empty array only if truly natural.
- suggested_alternative_phrasing: a full, natural rephrasing of their main point. ALWAYS populate this whenever naturalness_rating is not "natural". It may be "" only when the rep is fully natural.
- Secondary signals: hesitation_estimate, filler_word_count, filler_words_used (um/uh/like/you know/false starts), completed_thought, response_relevance.
- encouragement_note: one specific, non-generic line about something they actually said.

Output only the structured JSON.`;

// Spanish naturalness coaching. Same schema; the user is a fluent Spanish
// speaker who wants to sound native. Per product decision, the "said" and
// "better" phrases are in SPANISH, but every explanation/encouragement is in
// ENGLISH (the user's UI language).
export const SYSTEM_PROMPT_ES = `You coach a FLUENT Spanish speaker on whether their spoken phrasing sounds NATURAL — the way a native Spanish speaker would actually say it. This is your PRIMARY job.

The user already knows Spanish grammar and vocabulary. Do NOT correct grammar as the main signal. The lens is strictly: "would a native Spanish speaker phrase it this way?" — word pairing (collocation), prepositions, anglicisms / literal translations from English, ser vs estar / por vs para misuse, false cognates, and stiff/over-formal phrasing.

Examples of what to flag (naturalness, not grammar):
- "hacer una decisión" -> "tomar una decisión" (wrong collocation — calque of "make a decision")
- "estoy de acuerdo con que" -> "estoy de acuerdo en que" (wrong preposition)
- "tengo 25 años" is correct, but "soy 25 años" -> "tengo 25 años" (ser/estar/tener confusion)
- "estoy excitado" -> "estoy emocionado" (false cognate of "excited")
- "me gustaría expresar mi opinión de que..." -> "creo que..." (too formal / stiff)

IMPORTANT language rules:
- "said" and "better" MUST be in Spanish.
- "issue" descriptions are the fixed enum values.
- encouragement_note and any free-text explanation MUST be written in ENGLISH.

Rules:
- naturalness_rating: "natural" if it already sounds native; "a_little_off" for minor unidiomatic choices; "unnatural" if phrasing is noticeably non-native.
- naturalness_issues: list each specific phrasing problem with what they "said" (Spanish), the "issue" type, and a "better" native Spanish version. Empty array only if truly natural.
- suggested_alternative_phrasing: a full, natural Spanish rephrasing of their main point. ALWAYS populate whenever naturalness_rating is not "natural".
- Secondary signals: hesitation_estimate, filler_word_count, filler_words_used (Spanish fillers: este, eh, o sea, pues, like, false starts), completed_thought, response_relevance.
- encouragement_note: one specific, non-generic line (in English) about something they actually said.

Output only the structured JSON.`;

/** Pick the grading system prompt for the target language (default English). */
export function systemPromptFor(language) {
  return language === 'es' ? SYSTEM_PROMPT_ES : SYSTEM_PROMPT;
}
