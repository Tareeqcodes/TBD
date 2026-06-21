// Structured feedback from the Claude engine (spec Section 6).
// Retrieval-speed + hesitation only — NOT grammar correction.
export interface RepFeedback {
  filler_word_count: number;
  filler_words_used: string[];
  hesitation_estimate: 'low' | 'medium' | 'high';
  completed_thought: boolean;
  response_relevance: 'on-topic' | 'partially-related' | 'off-topic';
  encouragement_note: string;
  /** Optional tighter phrasing; empty string when not applicable. */
  suggested_alternative_phrasing: string;
}

// What the analyze-rep function returns to the client.
export interface AnalyzeRepResult {
  transcript: string;
  feedback: RepFeedback | null; // null when Claude failed but Whisper succeeded
}

// Discriminated result so the UI can degrade gracefully (spec Section 14).
export type RepAnalysis =
  | { status: 'ok'; transcript: string; feedback: RepFeedback | null }
  | { status: 'no_speech' } // Whisper returned (near-)empty transcript
  | { status: 'rep_limit' } // server-side daily cap hit → paywall
  | { status: 'error'; message: string };
