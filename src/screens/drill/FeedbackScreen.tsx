import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing, typography } from '../../theme';
import { getPrompt } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { analyzeRep } from '../../services/repAnalysis';
import {
  reflexScore,
  flowWpm,
  flowScore,
  smoothnessScore,
  fluencyScore,
  formatReflex,
  scoreTier,
} from '../../lib/metrics';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Feedback'>;

type State = { kind: 'loading' } | { kind: 'analysis'; result: RepAnalysis };

const LOADING_MESSAGES = [
  'Listening back to your rep…',
  'Reading the transcript…',
  'Scoring your reflex…',
];

// Disfluencies we always highlight; legitimate words like "like/so" are only
// highlighted when Claude explicitly flagged them as fillers.
const DISFLUENCIES = ['um', 'uh', 'uhh', 'umm', 'er', 'erm', 'ah', 'hmm', 'mm', 'mhm'];

export function FeedbackScreen({ route, navigation }: Props) {
  const { mode, sessionLength, promptIndex, totalPrompts, audioUri, reflexMs, durationMs } =
    route.params;
  const isLast = promptIndex + 1 >= totalPrompts;
  const isSubscribed = useAppStore((s) => s.isSubscribed);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const [state, setState] = useState<State>(
    audioUri
      ? { kind: 'loading' }
      : { kind: 'analysis', result: { status: 'error', message: 'no_audio' } }
  );
  const [loadingMsg, setLoadingMsg] = useState(LOADING_MESSAGES[0]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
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
      userId: useAppStore.getState().userId,
      subscribed: useAppStore.getState().isSubscribed,
    }).then((result) => setState({ kind: 'analysis', result }));
  }, [audioUri, mode, promptIndex]);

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

  const tryAgain = () =>
    navigation.replace('DrillSession', { mode, sessionLength, promptIndex });
  const goNext = () => {
    if (isLast) navigation.replace('SessionSummary', { mode, repsCompleted: totalPrompts });
    else
      navigation.replace('DrillSession', {
        mode,
        sessionLength,
        promptIndex: promptIndex + 1,
      });
  };

  return (
    <Screen scroll>
      {/* Playback — never blocked on the APIs */}
      {audioUri ? (
        <View style={styles.playback}>
          <Button label={playLabel} variant="secondary" onPress={togglePlay} />
          <AppText variant="caption" color={colors.textMuted}>
            {status.isLoaded
              ? `${status.currentTime.toFixed(1)}s / ${status.duration.toFixed(1)}s`
              : 'Loading audio…'}
          </AppText>
        </View>
      ) : null}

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
          reflexMs={reflexMs}
          durationMs={durationMs}
          isSubscribed={isSubscribed}
          onUpgrade={() => navigation.navigate('Paywall')}
        />
      )}

      <View style={styles.footer}>
        {audioUri ? (
          <Button label="↻  Try this prompt again" variant="secondary" onPress={tryAgain} />
        ) : null}
        <Button label={isLast ? 'Finish session' : 'Next prompt'} onPress={goNext} />
      </View>
    </Screen>
  );
}

function ResultBody({
  result,
  reflexMs,
  durationMs,
  isSubscribed,
  onUpgrade,
}: {
  result: RepAnalysis;
  reflexMs: number | null;
  durationMs: number;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  if (result.status === 'no_speech') {
    return (
      <Notice
        tone={colors.warning}
        title="Didn't catch that"
        body="We couldn't hear speech in that one — give it another go. It won't count against your streak."
      />
    );
  }
  if (result.status === 'rep_limit') {
    return (
      <View>
        <Notice
          tone={colors.accent}
          title="That's today's free reps"
          body="Go unlimited to keep drilling and unlock your full coaching detail."
        />
        <Button label="See options" onPress={onUpgrade} style={styles.upgradeBtn} />
      </View>
    );
  }
  if (result.status === 'error') {
    if (result.message === 'no_audio') {
      return <Notice tone={colors.warning} title="Analysis unavailable" body="No recording to analyze." />;
    }
    return (
      <Notice
        tone={colors.warning}
        title="Analysis unavailable"
        body={`Your playback is above. Error:\n\n${result.message}`}
      />
    );
  }

  return (
    <Scorecard
      transcript={result.transcript}
      feedback={result.feedback}
      reflexMs={reflexMs}
      durationMs={durationMs}
      isSubscribed={isSubscribed}
      onUpgrade={onUpgrade}
    />
  );
}

function Scorecard({
  transcript,
  feedback,
  reflexMs,
  durationMs,
  isSubscribed,
  onUpgrade,
}: {
  transcript: string;
  feedback: RepFeedback | null;
  reflexMs: number | null;
  durationMs: number;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  // Pure metric computation.
  const metrics = useMemo(() => {
    const speakingMs = Math.max(0, durationMs - (reflexMs ?? 0));
    const wpm = flowWpm(transcript, speakingMs);
    const dials = {
      reflex: reflexScore(reflexMs),
      flow: flowScore(wpm),
      smoothness: smoothnessScore(feedback),
    };
    return { wpm, dials, score: fluencyScore(dials) };
  }, [transcript, feedback, reflexMs, durationMs]);

  // Side-effect: record best + score history once, and capture the celebration.
  const recordedRef = useRef(false);
  const [celebration, setCelebration] = useState<{ isBest: boolean; trend: number | null }>({
    isBest: false,
    trend: null,
  });
  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    const store = useAppStore.getState();
    const prevHistory = store.scoreHistory;
    const isBest = store.recordReflex(reflexMs);
    store.recordRep(metrics.score, reflexMs);
    const avg = prevHistory.length
      ? prevHistory.reduce((s, n) => s + n, 0) / prevHistory.length
      : null;
    const trend = avg != null && metrics.score != null ? Math.round(metrics.score - avg) : null;
    setCelebration({ isBest, trend });
  }, [metrics.score, reflexMs]);

  const bestReflexMs = useAppStore((s) => s.bestReflexMs);
  const fillerSet = useMemo(() => {
    const flagged = (feedback?.filler_words_used ?? []).map((w) => w.toLowerCase());
    return new Set([...DISFLUENCIES, ...flagged]);
  }, [feedback]);

  return (
    <View>
      {celebration.isBest && reflexMs != null ? (
        <View style={styles.bestBanner}>
          <AppText variant="label" color={colors.onAccent}>
            ⚡ New personal best reflex!
          </AppText>
        </View>
      ) : null}

      {/* Hero: Fluency Score */}
      <View style={styles.hero}>
        <Tag label="FLUENCY SCORE" />
        <View style={styles.heroRow}>
          <Text style={styles.heroScore}>{metrics.score ?? '—'}</Text>
          <View style={styles.heroSide}>
            <AppText variant="heading" color={colors.accent}>
              {scoreTier(metrics.score)}
            </AppText>
            {celebration.trend != null ? (
              <AppText
                variant="caption"
                color={celebration.trend >= 0 ? colors.success : colors.warning}
              >
                {celebration.trend >= 0 ? `▲ +${celebration.trend}` : `▼ ${celebration.trend}`} vs your avg
              </AppText>
            ) : (
              <AppText variant="caption" color={colors.textFaint}>
                your first scored rep
              </AppText>
            )}
          </View>
        </View>
      </View>

      {/* Three dials */}
      <View style={styles.dials}>
        <Dial
          icon="⚡"
          label="Reflex"
          value={formatReflex(reflexMs)}
          sub={bestReflexMs != null ? `best ${formatReflex(bestReflexMs)}` : 'first'}
          score={metrics.dials.reflex}
          color={colors.accent}
        />
        <Dial
          icon="🌊"
          label="Flow"
          value={metrics.wpm != null ? `${metrics.wpm}` : '—'}
          sub="wpm"
          score={metrics.dials.flow}
          color={colors.success}
        />
        <Dial
          icon="🎯"
          label="Smoothness"
          value={feedback ? feedback.hesitation_estimate : '—'}
          sub={feedback ? `${feedback.filler_word_count} fillers` : 'pending'}
          score={metrics.dials.smoothness}
          color={colors.warning}
        />
      </View>

      {/* Encouragement */}
      {feedback?.encouragement_note ? (
        <View style={styles.noteCard}>
          <AppText variant="body">{feedback.encouragement_note}</AppText>
        </View>
      ) : feedback === null ? (
        <AppText variant="caption" color={colors.textFaint} style={styles.note}>
          Speed scores are from your audio. The coaching layer (Claude) didn't respond this
          time — transcript is below.
        </AppText>
      ) : null}

      {/* Transcript with fillers highlighted */}
      {transcript ? (
        <View style={styles.transcriptCard}>
          <AppText variant="caption" color={colors.textFaint}>
            WHAT YOU SAID
          </AppText>
          <HighlightedTranscript transcript={transcript} fillerSet={fillerSet} />
        </View>
      ) : null}

      {/* Tighter phrasing — paid */}
      {feedback && isSubscribed && feedback.suggested_alternative_phrasing ? (
        <View style={styles.suggestion}>
          <AppText variant="caption" color={colors.textMuted}>
            TIGHTER
          </AppText>
          <AppText variant="body">{feedback.suggested_alternative_phrasing}</AppText>
        </View>
      ) : feedback && !isSubscribed && feedback.suggested_alternative_phrasing ? (
        <Button
          label="🔒  Unlock tighter phrasing"
          variant="ghost"
          onPress={onUpgrade}
          style={styles.upgradeBtn}
        />
      ) : null}
    </View>
  );
}

function Dial({
  icon,
  label,
  value,
  sub,
  score,
  color,
}: {
  icon: string;
  label: string;
  value: string;
  sub: string;
  score: number | null;
  color: string;
}) {
  return (
    <View style={styles.dial}>
      <AppText variant="caption" color={colors.textMuted}>
        {icon} {label}
      </AppText>
      <AppText variant="title" style={styles.dialValue}>
        {value}
      </AppText>
      <AppText variant="caption" color={colors.textFaint}>
        {sub}
      </AppText>
      <View style={styles.dialTrack}>
        <View
          style={[styles.dialFill, { width: `${score ?? 0}%`, backgroundColor: color }]}
        />
      </View>
    </View>
  );
}

function HighlightedTranscript({
  transcript,
  fillerSet,
}: {
  transcript: string;
  fillerSet: Set<string>;
}) {
  const tokens = transcript.split(/(\s+)/); // keep whitespace tokens
  return (
    <Text style={[typography.body, { color: colors.text, marginTop: spacing.sm }]}>
      {tokens.map((tok, i) => {
        const clean = tok.toLowerCase().replace(/[^a-z']/g, '');
        const isFiller = clean.length > 0 && fillerSet.has(clean);
        return (
          <Text key={i} style={isFiller ? styles.filler : undefined}>
            {tok}
          </Text>
        );
      })}
    </Text>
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
    padding: spacing.md,
    gap: spacing.sm,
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
  loadingMsg: { marginTop: spacing.xs },

  bestBanner: {
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  hero: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginTop: spacing.xs,
  },
  heroScore: {
    fontSize: 64,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -1,
  },
  heroSide: { flex: 1, gap: spacing.xs },

  dials: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  dial: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  dialValue: { marginVertical: spacing.xs },
  dialTrack: {
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  dialFill: { height: '100%', borderRadius: radius.pill },

  noteCard: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  note: { marginTop: spacing.md },
  transcriptCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  filler: {
    color: colors.record,
    backgroundColor: 'rgba(219,79,87,0.12)',
    fontWeight: '700',
  },
  suggestion: {
    marginTop: spacing.md,
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  upgradeBtn: { marginTop: spacing.md },

  notice: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  noticeBody: { marginTop: spacing.xs },

  footer: { marginTop: spacing.xl, gap: spacing.sm },
});
