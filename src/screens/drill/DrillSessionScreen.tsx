import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, WaveBars } from '../../components';
import { fonts, radius, spacing } from '../../theme';
import {
  getPrompt,
  getPromptCategory,
  getCategoryPrompt,
  seededPick,
  CATEGORY_LABELS,
  MAX_RECORDING_SECONDS,
  PROMPTS_PER_SESSION,
} from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { speak, stopSpeech } from '../../services/speech';
import { logEvent } from '../../services/analytics';
import { useDrillSession, type RepMeta } from '../../hooks/useDrillSession';
import { formatClock } from '../../lib/metrics';
import { fetchResponseHint } from '../../services/responseHint';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'DrillSession'>;

// The drill is a full-screen dark "instrument" — a focus surface, so it stays
// dark in both light and dark themes. Colors are fixed, not from the palette.
const INK = '#171512';
const PAPER = '#FDFBF4';
const LIME = '#C8F04A';
const CORAL = '#FF7A4D';
const MUTED = '#8C877C';

// Feature 1 — Stuck Helper fallback, used only if the cue-specific hint (see
// `nearStuck` below) hasn't come back yet by the time the popup would show.
const STUCK_PHRASES = [
  "Try starting with: 'What I mean is…'",
  "Try: 'The thing is…'",
  "Try: 'To be honest…'",
  "Try: 'What I'm trying to say is…'",
];

export function DrillSessionScreen({ route, navigation }: Props) {
  const {
    mode,
    sessionLength,
    promptIndex = 0,
    coachCategory,
    ritual,
    customPrompts,
    sessionSeed = 0,
    echoTarget,
  } = route.params;
  const isEcho = typeof echoTarget === 'string' && echoTarget.length > 0;
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const dailyPrompts = useAppStore((s) => s.byLang[s.activeLanguage].dailyPrompts);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const handsFreeModeEnabled = useAppStore((s) => s.handsFreeModeEnabled);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  // EXPERIMENTAL (Phase 2b): pre-speech word-pairing hint — trivially removable.
  const showPairingHint = useAppStore((s) =>
    s.phrasings.some((p) => p.issueType === 'wrong_collocation')
  );

  // Prompt source priority: echo target > explicit custom list > coaching
  // category > today's generated morning prompts (ritual) > seed pool.
  const ritualPrompts =
    ritual && dailyPrompts && dailyPrompts.date === new Date().toISOString().slice(0, 10)
      ? dailyPrompts.prompts
      : null;
  const customList = customPrompts && customPrompts.length > 0 ? customPrompts : null;

  const total = customList ? customList.length : PROMPTS_PER_SESSION[sessionLength];
  const promptText = isEcho
    ? echoTarget!
    : customList
      ? customList[promptIndex % customList.length]
      : coachCategory
        ? getCategoryPrompt(activeLanguage, mode, coachCategory, promptIndex, sessionSeed)
        : ritualPrompts
          ? seededPick(ritualPrompts, promptIndex, sessionSeed)
          : getPrompt(activeLanguage, mode, promptIndex, sessionSeed);
  const promptCategory: string = customList
    ? 'unknown'
    : coachCategory
      ? coachCategory
      : ritualPrompts
        ? 'unknown'
        : getPromptCategory(activeLanguage, mode, promptIndex, sessionSeed);
  const maxRecordingSeconds = MAX_RECORDING_SECONDS[mode];

  // Reset the per-session score/reflex buffer at the start of a session (never
  // for an echo re-record — that's a detour, not a new session).
  useEffect(() => {
    if (!isEcho && promptIndex === 0) {
      useAppStore.getState().startSession();
      logEvent('session_started', { mode, sessionLength, ritual: !!ritual, total });
    }
  }, [promptIndex, isEcho]);

  // A late-firing recorder auto-stop (~1s after Exit) can otherwise call
  // onComplete and push the user into Feedback → and, in hands-free, into the
  // NEXT rep — after they've already navigated Home. Setting this ref on Exit
  // makes any tail-end completion a no-op.
  const exitedRef = useRef(false);

  const onComplete = useCallback(
    (uri: string | null, meta: RepMeta) => {
      if (exitedRef.current) return; // ignore late completions after Exit
      if (isEcho) {
        navigation.replace('EchoResult', { target: echoTarget!, audioUri: uri });
        return;
      }
      navigation.replace('Feedback', {
        mode,
        sessionLength,
        promptIndex,
        totalPrompts: total,
        promptText,
        category: promptCategory,
        audioUri: uri,
        reflexMs: meta.reflexMs,
        durationMs: meta.durationMs,
        usedHint: meta.usedHint,
        coachCategory,
        ritual,
        customPrompts,
        sessionSeed,
      });
    },
    [navigation, isEcho, echoTarget, mode, sessionLength, promptIndex, total, promptText, promptCategory, coachCategory, ritual, customPrompts, sessionSeed]
  );

  // Feature 2 — hands-free: read the prompt aloud, then start the countdown.
  const prelude = useCallback(
    () =>
      new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        try {
          speak(promptText, { language: activeLanguage, onDone: finish });
        } catch {
          finish();
        }
        setTimeout(finish, 9000);
      }),
    [promptText, activeLanguage]
  );

  const { phase, countdownValue, elapsedMs, metering, stuck, nearStuck, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds,
    onComplete,
    prelude: handsFreeModeEnabled ? prelude : undefined,
  });

  // Cue-specific recovery line — prefetched on early silence (`nearStuck`,
  // well before the popup at `stuck`) so it's usually ready in time. Falls
  // back to a generic phrase only if the fetch hasn't landed yet.
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    setHint(null);
  }, [promptIndex]);
  useEffect(() => {
    if (!nearStuck) return;
    let cancelled = false;
    fetchResponseHint(promptText).then((h) => {
      if (!cancelled) setHint(h.starter);
    });
    return () => {
      cancelled = true;
    };
  }, [nearStuck, promptText]);
  const fallbackPhrase = useMemo(
    () => STUCK_PHRASES[Math.floor(Math.random() * STUCK_PHRASES.length)],
    [promptIndex]
  );
  const stuckPhrase = hint ?? fallbackPhrase;

  // Read the prompt aloud during the countdown (if enabled). Stop the moment
  // recording starts so it never talks over the user, and on unmount.
  useEffect(() => {
    if (phase === 'recording') {
      stopSpeech();
      return;
    }
    if (phase === 'countdown' && ttsEnabled && !handsFreeModeEnabled) {
      speak(promptText, { language: activeLanguage });
    }
  }, [phase, ttsEnabled, handsFreeModeEnabled, promptText, activeLanguage]);

  useEffect(() => () => {
    stopSpeech();
  }, []);

  const onExit = () => {
    // Cancel any in-flight completion + TTS so the user actually leaves — a
    // late auto-stop after Exit was cascading into Feedback → next rep.
    exitedRef.current = true;
    stopSpeech();
    if (isEcho) navigation.goBack();
    else navigation.navigate('Main', { screen: 'Home' });
  };

  // Mic permission denied (Section 14 error state) — on the dark instrument.
  if (phase === 'denied') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.deniedBody}>
          <AppText variant="display" center color={PAPER}>
            🎙️
          </AppText>
          <AppText variant="title" center color={PAPER}>
            Microphone access is off
          </AppText>
          <AppText variant="body" color={MUTED} center>
            This whole app is about speaking out loud. Enable the microphone in Settings to start
            drilling.
          </AppText>
        </View>
        <View style={styles.deniedFooter}>
          <Pressable style={styles.limePill} onPress={() => Linking.openSettings()}>
            <AppText variant="heading" color={INK}>
              Open Settings
            </AppText>
          </Pressable>
          <Pressable style={styles.exitBig} onPress={onExit}>
            <AppText variant="label" color={MUTED}>
              Go back
            </AppText>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const isRecording = phase === 'recording';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <AppText variant="overline" color={LIME} mono>
          {isEcho ? 'ECHO IT' : `CUE ${promptIndex + 1} OF ${total}`}
        </AppText>
        <Pressable onPress={onExit} accessibilityRole="button" accessibilityLabel="Exit">
          <AppText variant="label" color={MUTED}>
            Exit
          </AppText>
        </Pressable>
      </View>

      {/* Coaching framing (non-echo) */}
      {!isEcho && coachCategory ? (
        <View style={styles.coachBanner}>
          <AppText variant="caption" color={PAPER}>
            🎯 Themed around {CATEGORY_LABELS[coachCategory].toLowerCase()} — your trickiest category
            lately.
          </AppText>
        </View>
      ) : null}

      {/* Cue */}
      <View style={styles.cueArea}>
        {isEcho ? (
          <AppText variant="overline" color={LIME} style={styles.echoLabel}>
            SAY IT NATURALLY
          </AppText>
        ) : null}
        <AppText variant="title" color={PAPER} style={styles.cueText}>
          {promptText}
        </AppText>
        {!isEcho && showPairingHint ? (
          <AppText variant="caption" color={MUTED} style={styles.pairingHint}>
            Watch your word pairings on this one.
          </AppText>
        ) : null}
      </View>

      {/* Stage */}
      {phase === 'requesting' ? (
        <View style={styles.stage}>
          <ActivityIndicator color={LIME} />
          <AppText variant="caption" color={MUTED} center>
            Getting the mic ready…
          </AppText>
        </View>
      ) : phase === 'countdown' ? (
        <View style={styles.stage}>
          <View style={styles.countWrap}>
            <RingPulse />
            <RingPulse delay={750} />
            <View style={styles.countDisc}>
              <AppText color={INK} style={styles.countNum}>
                {countdownValue}
              </AppText>
            </View>
          </View>
          <AppText variant="caption" color={MUTED} center>
            Breathe. Speak when it turns green.
          </AppText>
        </View>
      ) : (
        <View style={styles.stage}>
          <View style={styles.recRow}>
            <BlinkDot />
            <AppText variant="label" color={CORAL} style={styles.listening}>
              LISTENING
            </AppText>
            <AppText variant="label" color={MUTED} mono>
              {formatClock(elapsedMs)}
            </AppText>
          </View>
          <WaveBars paused={false} height={88} />
          <AppText variant="caption" color={MUTED} center>
            {`Auto-stops on silence · max ${maxRecordingSeconds}s`}
          </AppText>
          <Pressable style={styles.limePill} onPress={stop} accessibilityRole="button" accessibilityLabel="Done speaking">
            <AppText variant="heading" color={INK}>
              Done speaking
            </AppText>
          </Pressable>
        </View>
      )}

      {/* Stuck Helper — a gentle whisper, never a modal. */}
      <StuckHint visible={stuck} phrase={stuckPhrase} />
    </SafeAreaView>
  );
}

// Two lime rings pulse outward behind the countdown number.
function RingPulse({ delay = 0 }: { delay?: number }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(anim, { toValue: 1, duration: 1500, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim, delay]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.ring,
        {
          opacity: anim.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
          transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1.7] }) }],
        },
      ]}
    />
  );
}

// The coral "listening" dot blinks.
function BlinkDot() {
  const anim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim, { toValue: 0.25, duration: 500, useNativeDriver: true }),
        Animated.timing(anim, { toValue: 1, duration: 500, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [anim]);
  return <Animated.View style={[styles.recDot, { opacity: anim }]} />;
}

// A subtle recovery-phrase card that slides up while the user is frozen.
function StuckHint({ visible, phrase }: { visible: boolean; phrase: string }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 260 : 140,
      useNativeDriver: true,
    }).start();
  }, [visible, anim]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.hintCard,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }],
        },
      ]}
    >
      <AppText variant="caption" color={LIME} style={styles.hintLabel}>
        FEELING STUCK? JUST START TALKING
      </AppText>
      <AppText variant="label" color={PAPER}>
        {phrase}
      </AppText>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: INK,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  coachBanner: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  cueArea: {
    flex: 1,
    justifyContent: 'center',
  },
  echoLabel: { marginBottom: spacing.sm },
  cueText: { fontSize: 26, lineHeight: 34 },
  pairingHint: { marginTop: spacing.sm },
  stage: {
    gap: spacing.md,
    alignItems: 'center',
    paddingBottom: spacing.md,
  },
  countWrap: {
    width: 150,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: LIME,
  },
  countDisc: {
    width: 112,
    height: 112,
    borderRadius: radius.pill,
    backgroundColor: LIME,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countNum: {
    fontFamily: fonts.mono,
    fontSize: 52,
    lineHeight: 56,
    color: INK,
    textAlign: 'center',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  recDot: {
    width: 9,
    height: 9,
    borderRadius: radius.pill,
    backgroundColor: CORAL,
  },
  listening: { letterSpacing: 1.2 },
  limePill: {
    alignSelf: 'stretch',
    backgroundColor: LIME,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 1,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  hintCard: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: 120,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 2,
  },
  hintLabel: { letterSpacing: 0.8 },
  deniedBody: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  deniedFooter: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  exitBig: {
    alignSelf: 'stretch',
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
});
