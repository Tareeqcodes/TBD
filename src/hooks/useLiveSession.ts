import { useCallback, useEffect, useRef, useState } from 'react';
import { getLivePersona } from '../constants/livePersonas';
import { createLiveSession } from '../services/liveSession';
import type { LivePhase, LiveSession, LiveTranscriptItem } from '../services/liveSession';
import type { Debrief } from '../services/rehearsal';
import type { Language } from '../store/useAppStore';

const DEFAULT_MAX_DURATION_SEC = 180; // 3-minute session cap (Pro cost control).

export interface UseLiveSession {
  phase: LivePhase;
  transcript: LiveTranscriptItem[];
  elapsed: number;
  maxDurationSec: number;
  error: string | null;
  debrief: Debrief | null;
  /** Re-connect after an error (start is also called automatically on mount). */
  start: () => void;
  beginUserTurn: () => void;
  endUserTurn: () => void;
  end: () => void;
}

// React-facing wrapper over the provider-agnostic LiveSession. It owns the
// session for the screen's lifetime, folds streaming transcript partials into a
// stable list, and mirrors the session's phase/elapsed/debrief into state. The
// screen stays declarative — it renders `phase` and calls the controls.
export function useLiveSession(args: {
  scenario: string;
  language: Language;
  maxDurationSec?: number;
}): UseLiveSession {
  const [phase, setPhase] = useState<LivePhase>('idle');
  const [transcript, setTranscript] = useState<LiveTranscriptItem[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [debrief, setDebrief] = useState<Debrief | null>(null);

  const sessionRef = useRef<LiveSession | null>(null);
  // Capture config once — a live call shouldn't tear down and restart because a
  // parent re-rendered with a new object identity.
  const configRef = useRef({
    scenario: args.scenario,
    language: args.language,
    maxDurationSec: args.maxDurationSec ?? DEFAULT_MAX_DURATION_SEC,
  });

  useEffect(() => {
    const { scenario, language, maxDurationSec } = configRef.current;
    const persona = getLivePersona(scenario);
    const session = createLiveSession(
      { scenario, language, persona, maxDurationSec },
      {
        onPhase: setPhase,
        onElapsed: setElapsed,
        onError: (message) => {
          setError(message);
          setPhase('error');
        },
        onEnded: setDebrief,
        onTranscript: (item) =>
          setTranscript((prev) => {
            // Upsert by id: partials share an id and grow; the final settles it.
            const idx = prev.findIndex((t) => t.id === item.id);
            if (idx === -1) return [...prev, item];
            const next = prev.slice();
            next[idx] = item;
            return next;
          }),
      }
    );
    sessionRef.current = session;
    void session.start();
    return () => {
      session.dispose();
      sessionRef.current = null;
    };
  }, []);

  const start = useCallback(() => {
    void sessionRef.current?.start();
  }, []);
  const beginUserTurn = useCallback(() => sessionRef.current?.beginUserTurn(), []);
  const endUserTurn = useCallback(() => sessionRef.current?.endUserTurn(), []);
  const end = useCallback(() => {
    void sessionRef.current?.end();
  }, []);

  return {
    phase,
    transcript,
    elapsed,
    maxDurationSec: configRef.current.maxDurationSec,
    error,
    debrief,
    start,
    beginUserTurn,
    endUserTurn,
    end,
  };
}
