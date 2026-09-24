import React, { useCallback, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon, WaveBars } from '../../components';
import { fonts, radius, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import { slipperyPhrasings, type PhrasingMemory } from '../../lib/phrasingMemory';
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
  const reinforcePhrasing = useAppStore((s) => s.reinforcePhrasing);

  // Snapshot the queue once so reinforcing (which changes the store) doesn't
  // reshuffle the list mid-session.
  const targets = useRef<PhrasingMemory[]>(
    slipperyPhrasings(useAppStore.getState().phrasings, MAX_PHRASES)
  ).current;

  const [index, setIndex] = useState(0);
  const [stage, setStage] = useState<'record' | 'confirm'>('record');
  const total = targets.length;
  const current = targets[index];

  const exit = () => {
    stopSpeech();
    navigation.goBack();
  };

  const onRepDone = useCallback(() => {
    if (!current) return;
    reinforcePhrasing(current.said);
    haptics.success();
    logEvent('rep_completed', { mode: 'speed_round', category: 'phrase_drill' });
    setStage('confirm');
  }, [current, reinforcePhrasing]);

  const next = () => {
    stopSpeech();
    if (index + 1 >= total) {
      navigation.goBack();
    } else {
      setIndex((i) => i + 1);
      setStage('record');
    }
  };

  // No slippery phrases (shouldn't normally be reachable — the entry is hidden).
  if (total === 0 || !current) {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.center}>
          <AppText variant="title" color={PAPER} center>
            Nothing slippery right now
          </AppText>
          <AppText variant="body" color={MUTED} center style={styles.emptySub}>
            Keep practicing — phrases you keep missing will show up here to drill.
          </AppText>
        </View>
        <Pressable style={styles.limePill} onPress={exit}>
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
      </View>

      {stage === 'record' ? (
        <Recorder
          key={index}
          countdownSeconds={countdownSeconds}
          onDone={onRepDone}
          onBack={exit}
        />
      ) : (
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
          <Pressable style={styles.limePill} onPress={next}>
            <AppText variant="heading" color={INK}>
              {index + 1 >= total ? 'Finish' : 'Next phrase'}
            </AppText>
          </Pressable>
        </View>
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
        <Pressable style={styles.limePill} onPress={() => Linking.openSettings()}>
          <AppText variant="heading" color={INK}>
            Open Settings
          </AppText>
        </Pressable>
        <Pressable style={styles.ghost} onPress={onBack}>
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
