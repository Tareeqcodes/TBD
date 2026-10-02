import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon, WaveBars } from '../../components';
import { fonts, radius, spacing } from '../../theme';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import { duePhrasings, slipperyPhrasings, type PhrasingMemory } from '../../lib/phrasingMemory';
import { gradePhrase } from '../../services/phrasingStore';
import { refreshPhrasings } from '../../services/appBootstrap';
import { speak, stopSpeech } from '../../services/speech';
import { haptics } from '../../lib/haptics';
import { logEvent } from '../../services/analytics';
import { useDrillSession, type RepMeta } from '../../hooks/useDrillSession';
import { formatClock } from '../../lib/metrics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'PhraseDrill'>;

// Dark "instrument" — a focus surface, fixed colors (like the drill/echo).
const INK = '#171512';
const PAPER = '#FDFBF4';
const LIME = '#C8F04A';
const CORAL = '#FF7A4D';
const MUTED = '#8C877C';

const MAX_PHRASES = 5;
const MAX_SECONDS = 12;

export function PhraseDrillScreen({ navigation }: Props) {
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const userId = useAppStore((s) => s.userId);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const reinforcePhrasing = useAppStore((s) => s.reinforcePhrasing);

  // Snapshot the queue once — prefer items DUE for spaced review, falling back to
  // the local "slippery" heuristic (offline / before the server store fills in).
  const targets = useRef<PhrasingMemory[]>(
    (() => {
      const all = useAppStore.getState().phrasings;
      const due = duePhrasings(all, MAX_PHRASES);
      return due.length > 0 ? due : slipperyPhrasings(all, MAX_PHRASES);
    })()
  ).current;

  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<'record' | 'confirm'>('record');
  // Verification state: a spinner while grading, and an inline retry message.
  const [checking, setChecking] = useState(false);
  const [attemptMsg, setAttemptMsg] = useState<string | null>(null);
  // Bumped to remount the recorder for a fresh attempt after a miss/no-speech.
  const [attempt, setAttempt] = useState(0);
  const total = targets.length;
  const current = targets[index];

  const exit = () => {
    stopSpeech();
    void refreshPhrasings();
    navigation.goBack();
  };

  // Verify the spoken attempt against the target natural phrasing. Only a real
  // match advances mastery (server-owned) — silence/misses never count.
  const onRepDone = useCallback(
    async (uri: string | null, _meta: RepMeta) => {
      if (!current) return;
      if (!uri) {
        setAttemptMsg("Didn't catch that — tap to try again.");
        setAttempt((a) => a + 1);
        return;
      }
      setChecking(true);
      setAttemptMsg(null);
      const result = await gradePhrase({
        audioUri: uri,
        target: current.natural,
        phrasingId: current.serverId,
        userId,
        subscribed: entitled(isSubscribed, 'unlimited_reps'),
      });
      setChecking(false);

      if (result.status === 'ok' && result.pass) {
        reinforcePhrasing(current.said); // optimistic; server owns the schedule
        haptics.success();
        logEvent('rep_completed', { mode: 'speed_round', category: 'phrase_drill' });
        setStage('confirm');
        return;
      }
      if (result.status === 'no_speech') {
        setAttemptMsg("Didn't catch that — say it out loud.");
      } else if (result.status === 'ok') {
        setAttemptMsg('Not quite. Listen, then say it again.');
        speak(current.natural, { language: activeLanguage });
      } else if (result.status === 'rep_limit') {
        setAttemptMsg("You've hit today's practice limit. Come back tomorrow.");
      } else {
        setAttemptMsg("Couldn't check that — check your connection and try again.");
      }
      haptics.light();
      setAttempt((a) => a + 1);
    },
    [current, userId, isSubscribed, reinforcePhrasing, activeLanguage]
  );

  const next = () => {
    stopSpeech();
    setAttemptMsg(null);
    if (index + 1 >= total) {
      void refreshPhrasings();
      navigation.goBack();
    } else {
      setIndex((i) => i + 1);
      setAttempt(0);
      setStage('record');
    }
  };

  // No due/slippery phrases (shouldn't normally be reachable — the entry is hidden).
  if (total === 0 || !current) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <AppText variant="title" color={PAPER} center>
            Nothing to review right now
          </AppText>
          <AppText variant="body" color={MUTED} center style={styles.emptySub}>
            Keep practicing — phrases you keep missing will show up here to drill.
          </AppText>
        </View>
        <Pressable style={styles.limePill} onPress={exit} accessibilityRole="button" accessibilityLabel="Done">
          <AppText variant="heading" color={INK}>
            Done
          </AppText>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={styles.header}>
        <AppText variant="overline" color={LIME} mono>
          PHRASE {index + 1} OF {total}
        </AppText>
        <Pressable onPress={exit} accessibilityRole="button" accessibilityLabel="Exit">
          <AppText variant="label" color={MUTED}>
            Exit
          </AppText>
        </Pressable>
      </View>

      {/* Cue — the natural version to lock in */}
      <View style={styles.cueArea}>
        <AppText variant="overline" color={LIME} style={styles.cueLabel}>
          SAY IT NATURALLY
        </AppText>
        <AppText variant="title" color={PAPER} style={styles.cueText}>
          "{current.natural}"
        </AppText>
        <View style={styles.insteadRow}>
          <AppText variant="caption" color={MUTED} style={styles.instead}>
            instead of "{current.said}"
          </AppText>
        </View>
        {attemptMsg ? (
          <AppText variant="caption" color={CORAL} style={styles.attemptMsg}>
            {attemptMsg}
          </AppText>
        ) : null}
      </View>

      {stage === 'confirm' ? (
        <View style={styles.stage}>
          <View style={styles.checkDisc}>
            <Icon name="check" size={30} color={INK} />
          </View>
          <AppText variant="heading" color={PAPER} center>
            That's one more you own.
          </AppText>
          <Pressable
            style={styles.ghostPill}
            onPress={() => speak(current.natural, { language: activeLanguage })}
            accessibilityRole="button"
            accessibilityLabel="Hear the natural version"
          >
            <Icon name="play" size={14} color={LIME} />
            <AppText variant="label" color={LIME}>
              Hear it again
            </AppText>
          </Pressable>
          <Pressable
            style={styles.limePill}
            onPress={next}
            accessibilityRole="button"
            accessibilityLabel={index + 1 >= total ? 'Finish' : 'Next phrase'}
          >
            <AppText variant="heading" color={INK}>
              {index + 1 >= total ? 'Finish' : 'Next phrase'}
            </AppText>
          </Pressable>
        </View>
      ) : checking ? (
        <View style={styles.stage}>
          <ActivityIndicator color={LIME} />
          <AppText variant="caption" color={MUTED}>
            Checking how you said it…
          </AppText>
        </View>
      ) : (
        <Recorder
          key={`${index}-${attempt}`}
          countdownSeconds={countdownSeconds}
          onDone={onRepDone}
          onBack={exit}
        />
      )}
    </SafeAreaView>
  );
}

function Recorder({
  countdownSeconds,
  onDone,
  onBack,
}: {
  countdownSeconds: number;
  onDone: (uri: string | null, meta: RepMeta) => void;
  onBack: () => void;
}) {
  const { phase, countdownValue, elapsedMs, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds: MAX_SECONDS,
    onComplete: onDone,
  });

  if (phase === 'denied') {
    return (
      <View style={styles.stage}>
        <AppText variant="heading" color={PAPER} center>
          Microphone is off
        </AppText>
        <Pressable style={styles.limePill} onPress={() => Linking.openSettings()} accessibilityRole="button" accessibilityLabel="Open Settings">
          <AppText variant="heading" color={INK}>
            Open Settings
          </AppText>
        </Pressable>
        <Pressable style={styles.ghost} onPress={onBack} accessibilityRole="button" accessibilityLabel="Go back">
          <AppText variant="label" color={MUTED}>
            Go back
          </AppText>
        </Pressable>
      </View>
    );
  }

  if (phase === 'requesting') {
    return (
      <View style={styles.stage}>
        <ActivityIndicator color={LIME} />
        <AppText variant="caption" color={MUTED}>
          Getting the mic ready…
        </AppText>
      </View>
    );
  }

  const isRecording = phase === 'recording';
  return (
    <View style={styles.stage}>
      {phase === 'countdown' ? (
        <>
          <View style={styles.disc}>
            <AppText style={styles.discNum}>{countdownValue}</AppText>
          </View>
          <AppText variant="caption" color={MUTED} center>
            Breathe. Say it when it turns green.
          </AppText>
        </>
      ) : (
        <>
          <View style={styles.recRow}>
            <View style={styles.recDot} />
            <AppText variant="label" color={CORAL} style={styles.listening}>
              LISTENING
            </AppText>
            <AppText variant="label" color={MUTED} mono>
              {formatClock(elapsedMs)}
            </AppText>
          </View>
          <WaveBars height={72} />
          <Pressable
            style={[styles.limePill, !isRecording && styles.pillDisabled]}
            onPress={stop}
            disabled={!isRecording}
            accessibilityRole="button"
            accessibilityLabel="Done saying it"
          >
            <AppText variant="heading" color={INK}>
              Done
            </AppText>
          </Pressable>
        </>
      )}
    </View>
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
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: spacing.sm },
  emptySub: { maxWidth: 300, marginTop: spacing.xs },
  cueArea: { flex: 1, justifyContent: 'center' },
  cueLabel: { marginBottom: spacing.sm },
  cueText: { fontSize: 26, lineHeight: 34 },
  insteadRow: { marginTop: spacing.sm },
  instead: { textDecorationLine: 'line-through' },
  attemptMsg: { marginTop: spacing.md },
  stage: {
    gap: spacing.md,
    alignItems: 'center',
    paddingBottom: spacing.md,
  },
  disc: {
    width: 108,
    height: 108,
    borderRadius: radius.pill,
    backgroundColor: LIME,
    alignItems: 'center',
    justifyContent: 'center',
  },
  discNum: {
    fontFamily: fonts.mono,
    fontSize: 46,
    lineHeight: 50,
    color: INK,
    textAlign: 'center',
    includeFontPadding: false,
  },
  checkDisc: {
    width: 76,
    height: 76,
    borderRadius: radius.pill,
    backgroundColor: LIME,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  recDot: { width: 9, height: 9, borderRadius: radius.pill, backgroundColor: CORAL },
  listening: { letterSpacing: 1.2 },
  limePill: {
    alignSelf: 'stretch',
    backgroundColor: LIME,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 1,
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  pillDisabled: { opacity: 0.5 },
  ghostPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.xs,
  },
  ghost: { paddingVertical: spacing.xs, alignItems: 'center' },
});
