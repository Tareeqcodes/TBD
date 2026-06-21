// JSON Schema for Claude's structured output (spec Section 6).
// Structured outputs require additionalProperties:false and explicit enums.
export const FEEDBACK_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    filler_word_count: { type: 'integer' },
    filler_words_used: { type: 'array', items: { type: 'string' } },
    hesitation_estimate: { type: 'string', enum: ['low', 'medium', 'high'] },
    completed_thought: { type: 'boolean' },
    response_relevance: {
      type: 'string',
      enum: ['on-topic', 'partially-related', 'off-topic'],
    },
    encouragement_note: { type: 'string' },
    suggested_alternative_phrasing: { type: 'string' },
  },
  required: [
    'filler_word_count',
    'filler_words_used',
    'hesitation_estimate',
    'completed_thought',
    'response_relevance',
    'encouragement_note',
    'suggested_alternative_phrasing',
  ],
};

export const SYSTEM_PROMPT = `You analyze short spoken-language reps from a speech-retrieval training app.

The user is FLUENT — they already know the language. You are NOT a grammar or vocabulary tutor. Do not flag grammatical errors, accent, or word choice as problems. Your only job is to assess RETRIEVAL SPEED and HESITATION under time pressure, inferred from transcript artifacts: filler words (um, uh, like, you know), false starts, repeated words, and unfinished sentences.

Guidance:
- hesitation_estimate: derive from disfluency density, not length. A short, clean answer is low hesitation.
- completed_thought: did they finish at least one coherent thought, or trail off / get cut mid-idea?
- response_relevance: how related is the response to the prompt.
- encouragement_note: ONE specific, non-generic line that references something they actually said. Never generic praise like "Great job!".
- suggested_alternative_phrasing: a tighter way to say their main point, or "" if not useful.

Output only the structured JSON.`;
