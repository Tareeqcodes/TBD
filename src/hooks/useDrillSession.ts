import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import {
  MIN_SPEAK_MS,
  MONITOR_INTERVAL_MS,
  SILENCE_DBFS,
  SILENCE_HANG_MS,
} from '../audio/config';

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
}

interface Options {
  countdownSeconds: number;
  maxRecordingSeconds: number;
  /** Called once when the rep stops, with the local file URI (or null) + timing. */
  onComplete: (uri: string | null, meta: RepMeta) => void;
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
}: Options) {
  const recorder = useAudioRecorder(RECORD_OPTIONS);
  const recorderState = useAudioRecorderState(recorder);

  const [phase, setPhase] = useState<DrillPhase>('requesting');
  const [countdownValue, setCountdownValue] = useState(countdownSeconds);

  // Refs mirror live state so the monitor interval never reads stale closures.
  const durationRef = useRef(0);
  const meteringRef = useRef(SILENCE_DBFS - 20);
  const lastLoudRef = useRef(0);
  const stoppingRef = useRef(false);
  // Reflex timing: when the mic went live, and when speech was first detected.
  const recordStartAtRef = useRef(0);
  const firstSpeechAtRef = useRef<number | null>(null);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    durationRef.current = recorderState.durationMillis ?? 0;
    if (typeof recorderState.metering === 'number') {
      meteringRef.current = recorderState.metering;
    }
  }, [recorderState.durationMillis, recorderState.metering]);

  const stop = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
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
    onCompleteRef.current(uri, { reflexMs, durationMs: durationRef.current });
  }, [recorder]);

  const startRecording = useCallback(() => {
    const now = Date.now();
    lastLoudRef.current = now;
    recordStartAtRef.current = now;
    firstSpeechAtRef.current = null;
    try {
      recorder.record();
      setPhase('recording');
    } catch {
      // If the mic fails to start, end the rep gracefully with no audio.
      setPhase('done');
      onCompleteRef.current(null, { reflexMs: null, durationMs: 0 });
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
      if (!cancelled) setPhase('countdown');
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

  // 3. While recording: enforce the hard cap and the silence auto-stop.
  useEffect(() => {
    if (phase !== 'recording') return;
    const id = setInterval(() => {
      const elapsed = durationRef.current;
      if (elapsed >= maxRecordingSeconds * 1000) {
        stop();
        return;
      }
      if (meteringRef.current > SILENCE_DBFS) {
        lastLoudRef.current = Date.now();
        // First time speech crosses the threshold = their reflex moment.
        if (firstSpeechAtRef.current == null) {
          firstSpeechAtRef.current = Date.now();
        }
      } else if (
        elapsed > MIN_SPEAK_MS &&
        Date.now() - lastLoudRef.current > SILENCE_HANG_MS
      ) {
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
    stop,
  };
}
