import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { getPrompt } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { analyzeRep } from '../../services/repAnalysis';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Feedback'>;

type State =
  | { kind: 'loading' }
  | { kind: 'analysis'; result: RepAnalysis };

const LOADING_MESSAGES = [
  'Listening back to your rep…',
  'Reading the transcript…',
  'Checking for hesitation…',
];

export function FeedbackScreen({ route, navigation }: Props) {
  const { mode, sessionLength, promptIndex, totalPrompts, audioUri } =
    route.params;
  const isLast = promptIndex + 1 >= totalPrompts;
  const isSubscribed = useAppStore((s) => s.isSubscribed);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const [state, setState] = useState<State>(
    audioUri ? { kind: 'loading' } : { kind: 'analysis', result: { status: 'error', message: 'no_audio' } }
  );
  const [loadingMsg, setLoadingMsg] = useState(LOADING_MESSAGES[0]);

  // Route audio to the speaker for playback (was in record mode during the rep).
  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(
      () => {}
    );
  }, []);

  // Kick off transcription + feedback once, on mount.
  const startedRef = useRef(false);
  useEffect(() => {
    if (startedRef.current || !audioUri) return;
    startedRef.current = true;
    analyzeRep({
      audioUri,
      mode,
      promptText: getPrompt(mode, promptIndex),
      userId: null, // Appwrite auth lands in Build step 2
    }).then((result) => setState({ kind: 'analysis', result }));
  }, [audioUri, mode, promptIndex]);

  // Rotate the loading copy so a multi-second wait doesn't feel like dead air.
  useEffect(() => {
    if (state.kind !== 'loading') return;
    let i = 0;
    const id = setInterval(() => {
      i = (i + 1) % LOADING_MESSAGES.length;
      setLoadingMsg(LOADING_MESSAGES[i]);
    }, 2200);
    return () => clearInterval(id);
  }, [state.kind]);

  const togglePlay = () => {
    if (!audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };

  const playLabel = status.playing
    ? '❚❚  Pause'
    : status.didJustFinish
      ? '↻  Replay'
      : '▶︎  Play your recording';

  const goNext = () => {
    if (isLast) {
      navigation.replace('SessionSummary', { mode, repsCompleted: totalPrompts });
    } else {
      navigation.replace('DrillSession', {
        mode,
        sessionLength,
        promptIndex: promptIndex + 1,
      });
    }
  };

  return (
    <Screen scroll>
      <AppText variant="title">Your rep</AppText>

      {/* Playback — the minimum viable outcome, never blocked on the APIs */}
      {audioUri ? (
        <View style={styles.playback}>
          <Button label={playLabel} variant="secondary" onPress={togglePlay} />
          <AppText variant="caption" color={colors.textMuted}>
            {status.isLoaded
              ? `${status.currentTime.toFixed(1)}s / ${status.duration.toFixed(1)}s`
              : 'Loading audio…'}
          </AppText>
        </View>
      ) : (
        <View style={styles.playback}>
          <AppText variant="body" color={colors.warning}>
            We couldn't save that recording.
          </AppText>
        </View>
      )}

      {state.kind === 'loading' ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator color={colors.accent} />
          <AppText variant="caption" color={colors.textMuted} style={styles.loadingMsg}>
            {loadingMsg}
          </AppText>
        </View>
      ) : (
        <ResultBody
          result={state.result}
          isSubscribed={isSubscribed}
          onUpgrade={() => navigation.navigate('Paywall')}
        />
      )}

      <View style={styles.footer}>
        <Button label={isLast ? 'Finish session' : 'Next prompt'} onPress={goNext} />
      </View>
    </Screen>
  );
}

function ResultBody({
  result,
  isSubscribed,
  onUpgrade,
}: {
  result: RepAnalysis;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  if (result.status === 'no_speech') {
    return (
      <Notice
        tone={colors.warning}
        title="Didn't catch that"
        body="We couldn't hear speech in that one — want to try the next prompt? It won't count against your streak."
      />
    );
  }

  if (result.status === 'rep_limit') {
    return (
      <View>
        <Notice
          tone={colors.accent}
          title="That's today's free reps"
          body="Go unlimited to keep drilling and unlock the full breakdown."
        />
        <Button label="See options" onPress={onUpgrade} style={styles.upgradeBtn} />
      </View>
    );
  }

  if (result.status === 'error') {
    if (result.message === 'no_audio') {
      return (
        <Notice
          tone={colors.warning}
          title="Analysis unavailable"
          body="No recording to analyze."
        />
      );
    }
    // Surface the real error while we're still wiring the backend (DEV aid).
    return (
      <Notice
        tone={colors.warning}
        title="Analysis unavailable"
        body={`Your playback is above. Error:\n\n${result.message}`}
      />
    );
  }

  // status === 'ok'
  return (
    <FeedbackCard
      transcript={result.transcript}
      feedback={result.feedback}
      isSubscribed={isSubscribed}
      onUpgrade={onUpgrade}
    />
  );
}

function FeedbackCard({
  transcript,
  feedback,
  isSubscribed,
  onUpgrade,
}: {
  transcript: string;
  feedback: RepFeedback | null;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  return (
    <View style={styles.feedbackCard}>
      {/* Hesitation is the headline — available to all tiers */}
      {feedback ? (
        <Row
          label="Hesitation"
          value={feedback.hesitation_estimate}
          valueColor={
            feedback.hesitation_estimate === 'low'
              ? colors.success
              : feedback.hesitation_estimate === 'high'
                ? colors.record
                : colors.warning
          }
        />
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Feedback engine didn't respond — transcript only this time.
        </AppText>
      )}

      {/* Full breakdown — paid tier (spec Section 8) */}
      {feedback && isSubscribed && (
        <>
          <Row label="Filler words" value={`${feedback.filler_word_count}`} />
          {feedback.filler_words_used.length > 0 && (
            <Row label="Used" value={feedback.filler_words_used.join(', ')} />
          )}
          <Row
            label="Completed thought"
            value={feedback.completed_thought ? 'yes' : 'trailed off'}
          />
          <Row label="Relevance" value={feedback.response_relevance} />
        </>
      )}

      {feedback?.encouragement_note ? (
        <AppText variant="body" style={styles.note}>
          {feedback.encouragement_note}
        </AppText>
      ) : null}

      {feedback && isSubscribed && feedback.suggested_alternative_phrasing ? (
        <View style={styles.suggestion}>
          <AppText variant="caption" color={colors.textMuted}>
            TIGHTER
          </AppText>
          <AppText variant="body">{feedback.suggested_alternative_phrasing}</AppText>
        </View>
      ) : null}

      {feedback && !isSubscribed && (
        <Button
          label="Unlock full breakdown"
          variant="ghost"
          onPress={onUpgrade}
          style={styles.upgradeBtn}
        />
      )}

      {transcript ? (
        <View style={styles.transcript}>
          <AppText variant="caption" color={colors.textFaint}>
            TRANSCRIPT
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {transcript}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

function Row({
  label,
  value,
  valueColor = colors.text,
}: {
  label: string;
  value: string;
  valueColor?: string;
}) {
  return (
    <View style={styles.row}>
      <AppText variant="body" color={colors.textMuted}>
        {label}
      </AppText>
      <AppText variant="label" color={valueColor}>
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
      <AppText variant="body" color={colors.textMuted} style={styles.noticeBody}>
        {body}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  playback: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  loadingCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    marginTop: spacing.md,
    alignItems: 'center',
    gap: spacing.md,
  },
  loadingMsg: {
    marginTop: spacing.xs,
  },
  feedbackCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  note: {
    marginTop: spacing.sm,
  },
  suggestion: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  transcript: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  notice: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  noticeBody: {
    marginTop: spacing.xs,
  },
  upgradeBtn: {
    marginTop: spacing.md,
  },
  footer: {
    marginTop: spacing.xl,
  },
});
