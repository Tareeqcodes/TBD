// Structured feedback from the Claude engine. PRIMARY signal = naturalness /
// word-choice (collocation); hesitation + fillers are secondary. NOT grammar.
export type NaturalnessRating = 'natural' | 'a_little_off' | 'unnatural';

export interface NaturalnessIssue {
  said: string;
  issue: 'wrong_collocation' | 'wrong_preposition' | 'literal_translation' | 'too_formal' | 'other';
  better: string;
}

export interface RepFeedback {
  // Primary — how native the phrasing sounded
  naturalness_rating: NaturalnessRating;
  naturalness_issues: NaturalnessIssue[];
  /** A full natural rephrasing; populated whenever rating isn't "natural". */
  suggested_alternative_phrasing: string;
  // Secondary — delivery
  hesitation_estimate: 'low' | 'medium' | 'high';
  filler_word_count: number;
  filler_words_used: string[];
  completed_thought: boolean;
  response_relevance: 'on-topic' | 'partially-related' | 'off-topic';
  encouragement_note: string;
}

// What the analyze-rep function returns to the client.
export interface AnalyzeRepResult {
  transcript: string;
  feedback: RepFeedback | null; // null when Claude failed but Whisper succeeded
}

/**
 * Why an analysis failed. The UI must not claim "you're offline" for a
 * server-side failure (a missing API key, a crashed function) — that sends
 * people chasing their wifi instead of the real problem.
 */
export type RepErrorReason =
  | 'network' // the request never reached the server
  | 'server' // the function answered, but with a failure
  | 'not_configured' // app.json IDs missing
  | 'no_audio'; // nothing was recorded

// Discriminated result so the UI can degrade gracefully (spec Section 14).
export type RepAnalysis =
  | { status: 'ok'; transcript: string; feedback: RepFeedback | null }
  | { status: 'no_speech' } // Whisper returned (near-)empty transcript
  | { status: 'rep_limit' } // server-side daily cap hit → paywall
  | { status: 'error'; message: string; reason?: RepErrorReason };
