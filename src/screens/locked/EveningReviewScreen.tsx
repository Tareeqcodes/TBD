import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import { Screen, AppText, Icon, WaveBars } from '../../components';
import { colors, fonts, radius, spacing, useThemedStyles } from '../../theme';
import { fetchCurveballs } from '../../services/dailyPrompts';
import { fetchResponseHint, fallbackResponseHint, type ResponseHint } from '../../services/responseHint';
import { analyzeRep } from '../../services/repAnalysis';
import { persistRecording } from '../../services/audioRetention';
import { entitled, resolveSessionLength } from '../../config/features';
import { PROMPTS_PER_SESSION } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { logEvent } from '../../services/analytics';
import { haptics } from '../../lib/haptics';
import { flowWpm, flowScore, smoothnessScore, fluencyScore } from '../../lib/metrics';
import type { RepAnalysis } from '../../types/feedback';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EveningReview'>;

// Curveball flow, stripped: start → rehearse (rapid-fire, one hero card, a
// live answer-clock) with lines on demand — no per-rep feedback screen
// interrupting the set. Scoring happens quietly in the background; the
// Session Summary (Ledger) is where it all lands.
const MAX_SEC = 20;

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const spell = (n: number) => (n >= 0 && n <= 10 ? NUMBER_WORDS[n] : `${n}`);

const RECORD_OPTIONS = { ...RecordingPresets.HIGH_QUALITY };
const pad = (n: number) => n.toString().padStart(2, '0');
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let styles: ReturnType<typeof makeStyles>;

export function EveningReviewScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const recorder = useAudioRecorder(RECORD_OPTIONS);

  // Same app-wide session length as Home/Speed Round/Live Rehearsal —
  // Quick/Standard are free, Custom (long/deep/marathon) needs Pro.
  const preferredDrillLength = useAppStore((s) => s.preferredDrillLength);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const total = PROMPTS_PER_SESSION[resolveSessionLength(preferredDrillLength, isSubscribed)];

  const [stage, setStage] = useState<'start' | 'rehearsal'>('start');
  const [curveballs, setCurveballs] = useState<string[] | null>(null);
  const [micDenied, setMicDenied] = useState(false);
  const [index, setIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [linesOpen, setLinesOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  // "Need a line?" — a hint tailored to the CURRENT curveball, not a generic
  // stall phrase. Prefetched per cue (see the effect below) so it's ready
  // well before anyone would tap the sheet open.
  const [hint, setHint] = useState<ResponseHint>(fallbackResponseHint());

  const elapsedRef = useRef(0);
  const stoppingRef = useRef(false);
  const repLimitHitRef = useRef(false);
  const activeRef = useRef(true);
  const hintCacheRef = useRef<Record<number, ResponseHint>>({});
  useEffect(() => () => {
    activeRef.current = false;
  }, []);

  // Prefetch a tailored hint for whichever curveball is active — starts as
  // soon as the set loads (well before "Start" is even tapped for cue 0, and
  // well before the answer clock starts for every cue after).
  useEffect(() => {
    if (!curveballs) return;
    const cached = hintCacheRef.current[index];
    if (cached) {
      setHint(cached);
      return;
    }
    setHint(fallbackResponseHint());
    let cancelled = false;
    fetchResponseHint(curveballs[index]).then((h) => {
      if (cancelled) return;
      hintCacheRef.current[index] = h;
      setHint(h);
    });
    return () => {
      cancelled = true;
    };
  }, [index, curveballs]);

  // Fetch the set once on mount. Sliced defensively to exactly `total` — the
  // offline fallback pool isn't guaranteed to match `count` exactly.
  useEffect(() => {
    let cancelled = false;
    fetchCurveballs(total).then((list) => {
      if (!cancelled) setCurveballs(list.slice(0, total));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Request the mic + prepare the recorder once we enter rehearsal.
  useEffect(() => {
    if (stage !== 'rehearsal') return;
    let cancelled = false;
    (async () => {
      const { granted } = await requestRecordingPermissionsAsync();
      if (cancelled) return;
      if (!granted) {
        setMicDenied(true);
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      try {
        await recorder.prepareToRecordAsync();
      } catch {
        // proceed anyway — record() will surface any real failure
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // The answer clock — ticks once a second while recording, hard-caps at 20s.
  const stopRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => {
      elapsedRef.current += 1;
      if (activeRef.current) setElapsedSec(elapsedRef.current);
      if (elapsedRef.current >= MAX_SEC) stopRef.current();
    }, 1000);
    return () => clearInterval(id);
  }, [recording]);

  // Best-effort release if we ever unmount mid-rep.
  useEffect(() => {
    return () => {
      if (!stoppingRef.current) recorder.stop().catch(() => {});
    };
  }, [recorder]);

  const onStart = () => {
    if (!curveballs || curveballs.length === 0) return;
    useAppStore.getState().startSession();
    logEvent('session_started', { mode: 'speed_round', sessionLength: 'curveball', total });
    setStage('rehearsal');
  };

  const startRecording = () => {
    if (recording || finishing || micDenied) return;
    elapsedRef.current = 0;
    setElapsedSec(0);
    try {
      recorder.record();
      setRecording(true);
      haptics.medium();
    } catch {
      // mic failed to start — silently skip this rep's recording
    }
  };

  // Score a curveball rep in the background — no feedback screen interrupts
  // the flow; results land in the store (and Session Summary) quietly.
  const scoreCurveball = async (promptText: string, uri: string | null, durationMs: number) => {
    if (!uri || repLimitHitRef.current) return;
    const store = useAppStore.getState();
    let result: RepAnalysis;
    try {
      result = await analyzeRep({
        audioUri: uri,
        mode: 'speed_round',
        promptText,
        category: 'unknown',
        userId: store.userId,
        subscribed: entitled(store.isSubscribed, 'unlimited_reps'),
      });
    } catch {
      result = { status: 'error', message: 'network' };
    }

    if (result.status === 'rep_limit') {
      repLimitHitRef.current = true; // stop hammering the cap for the rest of the set
      return;
    }
    if (result.status === 'no_speech') return;

    if (result.status === 'error') {
      const durableUri = await persistRecording(uri).catch(() => uri);
      store.enqueuePendingRep({
        language: store.activeLanguage,
        audioUri: durableUri ?? uri,
        promptText,
        mode: 'speed_round',
        category: 'unknown',
        reflexMs: null,
        durationMs,
        usedHint: false,
        ritual: false,
      });
      return;
    }

    const feedback = result.feedback;
    const wpm = flowWpm(result.transcript, durationMs);
    const score = fluencyScore({ reflex: null, flow: flowScore(wpm), smoothness: smoothnessScore(feedback) });
    const durableUri = await persistRecording(uri).catch(() => uri);
    const outcome = store.completeRep({
      score,
      reflexMs: null,
      fillerCount: feedback?.filler_word_count ?? null,
      hesitation: feedback?.hesitation_estimate ?? null,
      fillerWords: feedback?.filler_words_used ?? [],
      naturalness: feedback?.naturalness_rating ?? null,
      naturalnessIssueCount: feedback?.naturalness_issues?.length ?? 0,
      usedHint: false,
      ritual: false,
      mode: 'speed_round',
      category: 'unknown',
      promptText,
      audioUri: durableUri,
    });
    store.recordRepPhrasings(feedback?.naturalness_issues ?? []);
    if (outcome.newBests.length > 0 || outcome.newBadges.length > 0) haptics.success();
    logEvent('rep_completed', {
      mode: 'speed_round',
      category: 'curveball',
      score,
      naturalness: feedback?.naturalness_rating ?? null,
      issues: feedback?.naturalness_issues?.length ?? 0,
    });
  };

  const stopRecording = async () => {
    if (!recording || stoppingRef.current || !curveballs) return;
    stoppingRef.current = true;
    haptics.light();
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri ?? null;
    } catch {
      uri = recorder.uri ?? null;
    }
    const durationMs = elapsedRef.current * 1000;
    if (activeRef.current) setRecording(false);
    stoppingRef.current = false;

    const promptText = curveballs[index];
    const isLast = index + 1 >= total;
    const scorePromise = scoreCurveball(promptText, uri, durationMs);

    if (isLast) {
      if (activeRef.current) setFinishing(true);
      await Promise.race([scorePromise, delay(6000)]);
      if (activeRef.current) {
        navigation.replace('SessionSummary', { mode: 'speed_round', repsCompleted: total, origin: 'curveball' });
      }
    } else {
      void scorePromise;
      if (activeRef.current) {
        setIndex((i) => i + 1);
        elapsedRef.current = 0;
        setElapsedSec(0);
      }
    }
  };
  stopRef.current = () => {
    void stopRecording();
  };

  // Abandon the set — no scoring for a rep in progress.
  const exit = () => {
    activeRef.current = false;
    if (recording) recorder.stop().catch(() => {});
    navigation.goBack();
  };

  const mins = Math.max(1, Math.round((total * MAX_SEC) / 60));

  // --- Start (9a) ---------------------------------------------------------
  if (stage === 'start') {
    return (
      <Screen>
        <Pressable onPress={() => navigation.goBack()} style={styles.mainLink} accessibilityRole="button" accessibilityLabel="Back to Practice">
          <Icon name="chevron-left" size={18} color={colors.textMuted} />
          <AppText variant="label" color={colors.textMuted}>
            Main
          </AppText>
        </Pressable>

        <AppText variant="overline" color={colors.textFaint} style={styles.startMeta}>
          EVENING REVIEW · {total} · ~{mins} MIN
        </AppText>
        <AppText style={styles.startHeadline}>
          Answer {spell(total)}
          {'\n'}curveballs.
        </AppText>

        <View style={styles.startCardWrap}>
          <View style={styles.firstCard}>
            <AppText variant="overline" color={colors.onLime} style={styles.firstLabel}>
              FIRST ONE
            </AppText>
            {curveballs ? (
              <AppText style={styles.firstText} color={colors.onLime}>
                "{curveballs[0]}"
              </AppText>
            ) : (
              <View style={styles.firstLoading}>
                <ActivityIndicator color={colors.onLime} />
                <AppText variant="body" color={colors.onLime}>
                  Lining them up…
                </AppText>
              </View>
            )}
            <View style={styles.firstMeta}>
              <Icon name="clock" size={15} color={colors.onLime} />
              <AppText variant="label" color={colors.onLime}>
                {MAX_SEC} seconds, out loud
              </AppText>
            </View>
          </View>
        </View>

        <Pressable
          onPress={onStart}
          disabled={!curveballs}
          accessibilityRole="button"
          accessibilityLabel="Start"
          style={[styles.startBtn, !curveballs && styles.startBtnDisabled]}
        >
          <Icon name="play" size={17} color={colors.onAccent} />
          <AppText variant="heading" color={colors.onAccent}>
            Start
          </AppText>
        </Pressable>
      </Screen>
    );
  }

  // --- Mic denied (rehearsal stage) --------------------------------------
  if (micDenied) {
    return (
      <Screen center>
        <AppText variant="title" center>
          Microphone is off
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.deniedSub}>
          Enable the mic in Settings to answer curveballs out loud.
        </AppText>
        <Pressable onPress={exit} style={styles.mainLink} accessibilityRole="button" accessibilityLabel="Go back">
          <AppText variant="label" color={colors.textMuted}>
            Go back
          </AppText>
        </Pressable>
      </Screen>
    );
  }

  // --- Rehearsal (9b) ------------------------------------------------------
  const secondsShown = recording ? Math.max(0, MAX_SEC - elapsedSec) : MAX_SEC;
  const fillPct = recording ? Math.min(100, (elapsedSec / MAX_SEC) * 100) : 0;

  return (
    <Screen>
      <View style={styles.hHeader}>
        <Pressable onPress={exit} accessibilityRole="button" accessibilityLabel="Exit">
          <Icon name="chevron-left" size={19} color={colors.textMuted} />
        </Pressable>
        <AppText variant="label" color={colors.text} mono>
          {index + 1} / {total}
        </AppText>
      </View>

      <View style={styles.progressRow}>
        {Array.from({ length: total }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.progressSeg,
              i < index && styles.progressSegDone,
              i === index && styles.progressSegCurrent,
            ]}
          />
        ))}
      </View>

      <View style={styles.hCard}>
        <AppText style={styles.hCardText} color={colors.onLime}>
          "{curveballs?.[index] ?? ''}"
        </AppText>

        <View style={styles.hWaveArea}>
          {recording ? <WaveBars color={colors.onLime} height={64} barWidth={3.5} gap={2.5} count={22} /> : null}
        </View>

        <View style={styles.hClockRow}>
          <AppText style={styles.hClock} color={colors.onLime}>
            0:{pad(secondsShown)}
          </AppText>
          <AppText variant="overline" color={colors.onLime} style={styles.hClockLabel}>
            {recording ? 'TIME LEFT' : 'YOU GET'}
          </AppText>
        </View>
        <View style={styles.hClockTrack}>
          <View style={[styles.hClockFill, { width: `${fillPct}%` }]} />
        </View>
      </View>

      <View style={styles.hFooter}>
        <Pressable
          onPress={recording ? () => stopRef.current() : startRecording}
          disabled={finishing}
          accessibilityRole="button"
          accessibilityLabel={recording ? 'Done' : 'Answer out loud'}
          style={[styles.hToggle, finishing && styles.hToggleDisabled]}
        >
          {recording ? (
            <>
              <View style={styles.hStopIcon} />
              <AppText variant="heading" color={colors.onAccent}>
                Done
              </AppText>
            </>
          ) : (
            <>
              <Icon name="mic" size={19} color={colors.lime} />
              <AppText variant="heading" color={colors.onAccent}>
                {finishing ? 'Wrapping up…' : 'Answer out loud'}
              </AppText>
            </>
          )}
        </Pressable>
        <Pressable
          onPress={() => setLinesOpen(true)}
          style={styles.needLine}
          accessibilityRole="button"
          accessibilityLabel="Need a line?"
        >
          <AppText variant="label" color={colors.textMuted} style={styles.needLineText}>
            Need a line?
          </AppText>
        </Pressable>
      </View>

      {/* Lines sheet (9c) — reference on demand, doesn't stop recording. */}
      <Modal visible={linesOpen} transparent animationType="slide" onRequestClose={() => setLinesOpen(false)}>
        <View style={styles.sheetOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setLinesOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <AppText variant="heading" style={styles.sheetTitle}>
              Lines you can use
            </AppText>
            <View>
              <AppText variant="overline" color={colors.textMuted} style={styles.sheetGroupLabel}>
                BUY A SECOND
              </AppText>
              <View style={styles.sheetLine}>
                <AppText variant="body">{hint.buySecond}</AppText>
              </View>
            </View>
            <View>
              <AppText variant="overline" color={colors.textMuted} style={styles.sheetGroupLabel}>
                HOLD YOUR GROUND
              </AppText>
              <View style={[styles.sheetLine, styles.sheetLineLast]}>
                <AppText variant="body">{hint.holdGround}</AppText>
              </View>
            </View>
            <Pressable onPress={() => setLinesOpen(false)} style={styles.sheetBack} accessibilityRole="button" accessibilityLabel="Back">
              <AppText variant="heading" color={colors.onAccent}>
                Back
              </AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    // Start (9a)
    mainLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
    startMeta: { marginTop: spacing.xl, letterSpacing: 1.6 },
    startHeadline: {
      fontFamily: fonts.extrabold,
      fontSize: 38,
      lineHeight: 43,
      letterSpacing: -1.6,
      color: colors.text,
      marginTop: spacing.xs + 2,
    },
    startCardWrap: { flex: 1, justifyContent: 'center', paddingVertical: spacing.lg },
    firstCard: {
      backgroundColor: colors.lime,
      borderRadius: radius.xl,
      padding: spacing.lg + 2,
    },
    firstLabel: { letterSpacing: 1.6 },
    firstText: {
      fontSize: 25,
      lineHeight: 33,
      letterSpacing: -0.5,
      fontFamily: fonts.bold,
      marginTop: spacing.sm + 2,
    },
    firstLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm + 2 },
    firstMeta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginTop: spacing.lg,
      paddingTop: spacing.md,
      borderTopWidth: 1,
      borderTopColor: 'rgba(23,21,18,0.22)',
    },
    startBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: spacing.md + 1,
      marginBottom: spacing.md,
    },
    startBtnDisabled: { opacity: 0.5 },

    deniedSub: { marginTop: spacing.sm, maxWidth: 300 },

    // Rehearsal (9b)
    hHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    progressRow: { flexDirection: 'row', gap: 5, marginTop: spacing.sm + 2 },
    progressSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
    progressSegDone: { backgroundColor: colors.text },
    progressSegCurrent: { backgroundColor: colors.lime },

    hCard: {
      flex: 1,
      minHeight: 0,
      marginTop: spacing.md,
      backgroundColor: colors.lime,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg + 2,
      paddingBottom: spacing.lg - 2,
    },
    hCardText: {
      fontSize: 28,
      lineHeight: 37,
      letterSpacing: -0.6,
      fontFamily: fonts.bold,
    },
    hWaveArea: {
      flex: 1,
      minHeight: 0,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.sm + 2,
    },
    hClockRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
    hClock: { fontFamily: fonts.black, fontSize: 44, letterSpacing: -2, lineHeight: 44 },
    hClockLabel: { letterSpacing: 1.6, paddingBottom: 6 },
    hClockTrack: {
      height: 4,
      borderRadius: 2,
      backgroundColor: 'rgba(23,21,18,0.2)',
      marginTop: spacing.md,
      overflow: 'hidden',
    },
    hClockFill: { height: '100%', borderRadius: 2, backgroundColor: colors.onLime },

    hFooter: { paddingVertical: spacing.md },
    hToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.md - 2,
      backgroundColor: colors.accent,
      borderRadius: 16,
      paddingVertical: spacing.md - 1,
      paddingHorizontal: spacing.md + 2,
    },
    hToggleDisabled: { opacity: 0.6 },
    hStopIcon: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.onAccent },
    needLine: { alignItems: 'center', marginTop: spacing.sm + 2 },
    needLineText: { textDecorationLine: 'underline' },

    // Lines sheet (9c)
    sheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(23,21,18,0.35)' },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    sheetTitle: { fontFamily: fonts.extrabold, fontSize: 19, letterSpacing: -0.5 },
    sheetGroupLabel: { letterSpacing: 1.4, marginTop: spacing.md + 2, marginBottom: spacing.xs },
    sheetLine: {
      paddingVertical: spacing.sm + 4,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    sheetLineLast: { borderBottomWidth: 1, borderBottomColor: colors.border },
    sheetBack: {
      marginTop: spacing.lg,
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: spacing.md - 2,
      alignItems: 'center',
    },
  });
