import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { demoScenario } from '../../constants/prompts';
import { flowWpm } from '../../lib/metrics';
import { useAppStore } from '../../store/useAppStore';
import { analyzeRep } from '../../services/repAnalysis';
import { entitled } from '../../config/features';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Result'>;

// Rebuilt per theme by the root screen; child components read the current value.
let styles: ReturnType<typeof makeStyles>;

export function ResultScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { audioUri, reflexMs, durationMs } = route.params;
  const setSignedIn = useAppStore((s) => s.setSignedIn);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const [analysis, setAnalysis] = useState<RepAnalysis | null>(null);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  }, []);

  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    if (!audioUri) {
      setAnalysis({ status: 'error', message: 'no_audio' });
      return;
    }
    analyzeRep({
      audioUri,
      mode: 'speed_round',
      promptText: demoScenario(useAppStore.getState().activeLanguage).prompt,
      userId: useAppStore.getState().userId,
      subscribed: entitled(useAppStore.getState().isSubscribed, 'unlimited_reps'),
    }).then(setAnalysis);
  }, [audioUri]);

  const togglePlay = () => {
    if (!audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };

  const saveProgress = () => {
    setSignedIn(true);
    navigation.navigate('Focus');
  };
  const skip = () => navigation.navigate('Focus');
  const retry = () => navigation.replace('FirstScenario');

  return (
    <Screen scroll>
      <Tag label="YOUR RESULT" color={colors.text} />

      {audioUri ? (
        <View style={styles.playback}>
          <Button
            label={status.playing ? '❚❚  Pause' : status.didJustFinish ? '↻  Replay' : '▶  Play your rep'}
            variant="secondary"
            onPress={togglePlay}
          />
        </View>
      ) : null}

      {analysis == null ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
          <AppText variant="caption" color={colors.textMuted} style={styles.loadingMsg}>
            Scoring your rep…
          </AppText>
        </View>
      ) : (
        <ResultBody analysis={analysis} reflexMs={reflexMs} durationMs={durationMs} />
      )}

      <View style={styles.footer}>
        {analysis?.status === 'no_speech' ? (
          <>
            <Button label="↻  Try again" onPress={retry} />
            <Button label="Skip" variant="ghost" onPress={skip} />
          </>
        ) : (
          <>
            <Button label="Save my progress  →" onPress={saveProgress} />
            <Button label="Maybe later" variant="ghost" onPress={skip} />
          </>
        )}
      </View>
    </Screen>
  );
}

function ResultBody({
  analysis,
  reflexMs,
  durationMs,
}: {
  analysis: RepAnalysis;
  reflexMs: number | null;
  durationMs: number;
}) {
  if (analysis.status === 'no_speech') {
    return (
      <Notice
        tone={colors.warning}
        title="Didn't catch that"
        body="We couldn't hear speech that time — give it another go."
      />
    );
  }
  if (analysis.status === 'error' || analysis.status === 'rep_limit') {
    return (
      <Notice
        tone={colors.warning}
        title="Couldn't score this one"
        body="Your rep is saved and you can keep going — scoring will be ready inside the app."
      />
    );
  }

  // status === 'ok'
  const { transcript, feedback } = analysis;
  const speakingMs = Math.max(0, durationMs - (reflexMs ?? 0));
  const wpm = flowWpm(transcript, speakingMs);
  const outcome = messageOutcome(feedback);
  const naturalness = naturalnessTile(feedback);
  const pace = paceTile(wpm);

  return (
    <View>
      <View style={[styles.outcomeBox, { backgroundColor: outcome.bg }]}>
        <AppText variant="label" color={outcome.color}>
          {outcome.icon}  {outcome.title}
        </AppText>
        <AppText variant="caption" color={colors.textMuted} style={styles.outcomeSub}>
          {outcome.sub}
        </AppText>
      </View>

      <View style={styles.tiles}>
        <Stat label="Naturalness" value={naturalness.value} valueColor={naturalness.color} />
        <Stat label="Pace" value={pace.value} valueColor={pace.color} />
      </View>

      {feedback?.suggested_alternative_phrasing ? (
        <View style={styles.suggestion}>
          <AppText variant="caption" color={colors.textFaint} style={styles.suggestionLabel}>
            A MORE NATURAL WAY TO SAY IT
          </AppText>
          <AppText variant="body" style={styles.suggestionText}>
            "{feedback.suggested_alternative_phrasing}"
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

// --- mapping real feedback → the mockup's three result elements ---

function messageOutcome(feedback: RepFeedback | null) {
  const across =
    feedback != null &&
    feedback.completed_thought &&
    feedback.response_relevance !== 'off-topic';
  if (across) {
    return {
      icon: '✓',
      title: 'You got the message across',
      sub: 'You stayed on topic and finished your thought — exactly the goal.',
      color: colors.success,
      bg: colors.successSoft,
    };
  }
  return {
    icon: '◐',
    title: 'Almost there',
    sub: 'You spoke, but the thought trailed off. Finishing it cleanly is the next win.',
    color: colors.warning,
    bg: colors.warningSoft,
  };
}

function naturalnessTile(feedback: RepFeedback | null) {
  // Use the real naturalness rating; fall back to hesitation only if the
  // (pre-redeploy) function didn't return it.
  const r = feedback?.naturalness_rating;
  if (r === 'natural') return { value: 'Good', color: colors.success };
  if (r === 'a_little_off') return { value: 'Okay', color: colors.warning };
  if (r === 'unnatural') return { value: 'Choppy', color: colors.record };
  const h = feedback?.hesitation_estimate;
  if (h === 'low') return { value: 'Good', color: colors.success };
  if (h === 'medium') return { value: 'Okay', color: colors.warning };
  if (h === 'high') return { value: 'Choppy', color: colors.record };
  return { value: '—', color: colors.textFaint };
}

function paceTile(wpm: number | null) {
  if (wpm == null) return { value: '—', color: colors.textFaint };
  if (wpm < 110) return { value: 'A few pauses', color: colors.warning };
  if (wpm > 170) return { value: 'A bit fast', color: colors.warning };
  return { value: 'Natural', color: colors.success };
}

function Stat({ label, value, valueColor }: { label: string; value: string; valueColor: string }) {
  return (
    <View style={styles.tile}>
      <AppText variant="caption" color={colors.textMuted}>
        {label}
      </AppText>
      <AppText variant="heading" color={valueColor} style={styles.tileValue}>
        {value}
      </AppText>
    </View>
  );
}

function Notice({ tone, title, body }: { tone: string; title: string; body: string }) {
  return (
    <View style={[styles.notice, { borderColor: tone }]}>
      <AppText variant="heading" color={tone}>
        {title}
      </AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.outcomeSub}>
        {body}
      </AppText>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  playback: { marginTop: spacing.md },
  loading: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.xl,
    marginTop: spacing.md,
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingMsg: { marginTop: spacing.xs },
  outcomeBox: {
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  outcomeSub: { lineHeight: 18, marginTop: spacing.xs },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  tileValue: { fontWeight: '600' },
  suggestion: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  suggestionLabel: { letterSpacing: 0.5 },
  suggestionText: { lineHeight: 21 },
  notice: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  footer: { marginTop: spacing.xl, gap: spacing.xs },
});
