import type { Language } from '../../store/useAppStore';
import type { LivePersona } from '../../constants/livePersonas';
import type { Debrief } from '../rehearsal';

// Provider-agnostic contract for a real-time voice rehearsal. The screen and the
// useLiveSession hook only ever talk to this interface — they never know whether
// the audio is coming from a LiveKit room + Cartesia (Stages 1–3) or the mock
// (Stage 0). Swap the implementation behind `createLiveSession` and nothing in
// the UI changes. This mirrors the philosophy of the file-based voice seam
// (services/speech.ts), extended to bidirectional streaming.

/** Who is talking in a given transcript line. */
export type LiveSpeaker = 'partner' | 'user';

/**
 * The call's lifecycle, coarse enough that the UI can drive off it directly:
 *  idle → connecting → listening ⇄ user_speaking → thinking → listening → … → ended
 * `error` is terminal-ish (the screen offers a retry / fallback).
 */
export type LivePhase =
  | 'idle'
  | 'connecting'
  | 'listening' // partner is done; waiting for the user to speak
  | 'user_speaking' // capturing the user's turn
  | 'thinking' // partner is forming a reply (STT+LLM+TTS latency)
  | 'partner_speaking' // partner audio is playing
  | 'ended'
  | 'error';

export interface LiveTranscriptItem {
  id: string;
  speaker: LiveSpeaker;
  text: string;
  /** false = a streaming partial that will be replaced; true = settled. */
  final: boolean;
}

export interface LiveSessionConfig {
  scenario: string;
  language: Language;
  persona: LivePersona;
  /** Hard cap on call length; the session auto-ends when reached. */
  maxDurationSec: number;
}

// The session pushes everything back through these callbacks. Real adapters map
// LiveKit room / data-channel events onto them; the mock fires them on timers.
export interface LiveSessionCallbacks {
  onPhase: (phase: LivePhase) => void;
  /** Fires for both partials (final=false) and settled lines (final=true). */
  onTranscript: (item: LiveTranscriptItem) => void;
  onElapsed: (seconds: number) => void;
  onError: (message: string) => void;
  /** The call finished (naturally, by cap, or via end()); carries the debrief. */
  onEnded: (debrief: Debrief) => void;
}

export interface LiveSession {
  /** Connect + play the partner's opening line. */
  start(): Promise<void>;
  /** Begin capturing the user's turn (real: unmute/VAD-open; mock: scripted). */
  beginUserTurn(): void;
  /** End the user's turn; the partner will respond. */
  endUserTurn(): void;
  /** End the whole call and produce a debrief. */
  end(): Promise<void>;
  /** Tear down transport/timers. Safe to call multiple times. */
  dispose(): void;
}
