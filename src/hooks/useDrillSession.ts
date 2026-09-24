import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import {
  HINT_PREFETCH_MS,
  MIN_SPEAK_MS,
  MONITOR_INTERVAL_MS,
  SILENCE_DBFS,
  SILENCE_HANG_MS,
  STUCK_HINT_MS,
  STUCK_GIVEUP_MS,
} from '../audio/config';
import { haptics } from '../lib/haptics';

export type DrillPhase =
  | 'requesting' // asking for mic permission / preparing
  | 'denied' // mic permission denied — show explainer
  | 'countdown' // 3..2..1 before the mic goes live
  | 'recording' // capturing audio
  | 'done'; // stopped; URI handed to onComplete

// Module-level so the recorder isn't re-created on every render.
const RECORD_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};

// Timing the rep captures the core skill metrics.
export interface RepMeta {
  /** Time-to-first-word, ms from mic-live to first detected speech (the "reflex"). */
  reflexMs: number | null;
  /** Total recorded length, ms. */
  durationMs: number;
  /** True if the Stuck Helper hint was surfaced during this rep (Feature 1). */
  usedHint: boolean;
}

interface Options {
  countdownSeconds: number;
  maxRecordingSeconds: number;
  /** Called once when the rep stops, with the local file URI (or null) + timing. */
  onComplete: (uri: string | null, meta: RepMeta) => void;
  /**
   * Optional async step run AFTER the mic is prepared but BEFORE the countdown
   * starts (Feature 2 — hands-free reads the prompt aloud here). Resolve it to
   * continue; rejections are swallowed so a failed prelude never blocks the rep.
   */
  prelude?: () => Promise<void>;
}

/**
 * The core drill loop as a state machine: permission → countdown → record →
 * (silence auto-stop | hard cap | manual stop) → done. No AI here — recording
 * and playback are the minimum viable outcome of every rep.
 */
export function useDrillSession({
  countdownSeconds,
  maxRecordingSeconds,
  onComplete,
  prelude,
}: Options) {
  const recorder = useAudioRecorder(RECORD_OPTIONS);
  const recorderState = useAudioRecorderState(recorder);

  const [phase, setPhase] = useState<DrillPhase>('requesting');
  const [countdownValue, setCountdownValue] = useState(countdownSeconds);
  // Feature 1 — Stuck Helper: true while the user is frozen in silence and the
  // recovery-phrase hint should be visible. Purely a UI signal.
  const [stuck, setStuck] = useState(false);
  // Fires earlier than `stuck` (HINT_PREFETCH_MS < STUCK_HINT_MS) — the screen
  // uses this to start fetching a cue-specific hint in the background, so it's
  // usually ready by the time `stuck` actually shows it.
  const [nearStuck, setNearStuck] = useState(false);

  // Refs mirror live state so the monitor interval never reads stale closures.
  const durationRef = useRef(0);
  const meteringRef = useRef(SILENCE_DBFS - 20);
  const lastLoudRef = useRef(0);
  const stoppingRef = useRef(false);
  // Reflex timing: when the mic went live, and when speech was first detected.
  const recordStartAtRef = useRef(0);
  const firstSpeechAtRef = useRef<number | null>(null);
  // Stuck Helper: mirrors `stuck` for the interval, and remembers whether the
  // hint ever showed so it can be logged on the finished rep.
  const stuckRef = useRef(false);
  const nearStuckRef = useRef(false);
  const usedHintRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const preludeRef = useRef(prelude);
  preludeRef.current = prelude;

  useEffect(() => {
    durationRef.current = recorderState.durationMillis ?? 0;
    if (typeof recorderState.metering === 'number') {
      meteringRef.current = recorderState.metering;
    }
  }, [recorderState.durationMillis, recorderState.metering]);

  const stop = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    haptics.light(); // recording stopped

    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri ?? null;
    } catch {
      uri = recorder.uri ?? null;
    }
    const reflexMs =
      firstSpeechAtRef.current != null
        ? firstSpeechAtRef.current - recordStartAtRef.current
        : null;
    setPhase('done');
    onCompleteRef.current(uri, {
      reflexMs,
      durationMs: durationRef.current,
      usedHint: usedHintRef.current,
    });
  }, [recorder]);

  const startRecording = useCallback(() => {
    const now = Date.now();
    lastLoudRef.current = now;
    recordStartAtRef.current = now;
    firstSpeechAtRef.current = null;
    stuckRef.current = false;
    nearStuckRef.current = false;
    usedHintRef.current = false;
    setStuck(false);
    setNearStuck(false);
    try {
      recorder.record();
      setPhase('recording');
      haptics.medium(); // the mic is live — a felt "go"
    } catch {
      // If the mic fails to start, end the rep gracefully with no audio.
      setPhase('done');
      onCompleteRef.current(null, { reflexMs: null, durationMs: 0, usedHint: false });
    }
  }, [recorder]);

  // 1. Request permission + prepare the recorder, then begin the countdown.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { granted } = await requestRecordingPermissionsAsync();
      if (cancelled) return;
      if (!granted) {
        setPhase('denied');
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      try {
        await recorder.prepareToRecordAsync();
      } catch {
        // proceed anyway; record() will surface failure
      }
      if (cancelled) return;
      // Hands-free: read the prompt aloud before the countdown. Best-effort —
      // a TTS failure must never strand the rep.
      if (preludeRef.current) {
        try {
          await preludeRef.current();
        } catch {
          // ignore — fall through to the countdown
        }
        if (cancelled) return;
      }
      setPhase('countdown');
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 2. Countdown ticks 1s at a time, then the mic goes live.
  useEffect(() => {
    if (phase !== 'countdown') return;
    setCountdownValue(countdownSeconds);
    let v = countdownSeconds;
    const id = setInterval(() => {
      v -= 1;
      if (v <= 0) {
        clearInterval(id);
        startRecording();
      } else {
        setCountdownValue(v);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [phase, countdownSeconds, startRecording]);

  // 3. While recording: enforce the hard cap, the silence auto-stop, and the
  //    Stuck Helper hint/grace for a user who freezes before saying anything.
  useEffect(() => {
    if (phase !== 'recording') return;
    const id = setInterval(() => {
      const now = Date.now();
      const elapsed = durationRef.current;
      if (elapsed >= maxRecordingSeconds * 1000) {
        stop();
        return;
      }

      if (meteringRef.current > SILENCE_DBFS) {
        // Speech detected — reset silence, capture reflex, hide any hint.
        lastLoudRef.current = now;
        if (firstSpeechAtRef.current == null) {
          firstSpeechAtRef.current = now;
        }
        if (stuckRef.current) {
          stuckRef.current = false;
          setStuck(false);
        }
        if (nearStuckRef.current) {
          nearStuckRef.current = false;
          setNearStuck(false);
        }
        return;
      }

      // Silent tick.
      const silentFor = now - lastLoudRef.current;
      const neverSpoke = firstSpeechAtRef.current == null;

      if (neverSpoke) {
        // Start fetching a cue-specific hint well before it would show, so
        // it's usually ready in time.
        if (silentFor > HINT_PREFETCH_MS && !nearStuckRef.current) {
          nearStuckRef.current = true;
          setNearStuck(true);
        }
        // Frozen from the start: surface the recovery hint, then wait out a
        // longer grace so it can actually help — rather than failing silently.
        if (silentFor > STUCK_HINT_MS && !stuckRef.current) {
          stuckRef.current = true;
          usedHintRef.current = true;
          setStuck(true);
        }
        if (elapsed > MIN_SPEAK_MS && silentFor > STUCK_GIVEUP_MS) {
          stop();
        }
      } else if (elapsed > MIN_SPEAK_MS && silentFor > SILENCE_HANG_MS) {
        // Normal end-of-answer trailing silence — unchanged core-loop timing.
        stop();
      }
    }, MONITOR_INTERVAL_MS);
    return () => clearInterval(id);
  }, [phase, maxRecordingSeconds, stop]);

  // Best-effort release if the screen unmounts mid-rep (backgrounding, back nav).
  useEffect(() => {
    return () => {
      if (!stoppingRef.current) {
        recorder.stop().catch(() => {});
      }
    };
  }, [recorder]);

  return {
    phase,
    countdownValue,
    elapsedMs: recorderState.durationMillis ?? 0,
    metering: recorderState.metering,
    maxRecordingSeconds,
    stuck,
    nearStuck,
    stop,
  };
}
