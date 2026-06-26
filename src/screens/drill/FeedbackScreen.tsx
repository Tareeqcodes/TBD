import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing, typography } from '../../theme';
import {
  getPrompt,
  getPromptCategory,
  getCategoryPrompt,
  type PromptCategory,
} from '../../constants/prompts';
import { useAppStore, type RepOutcome } from '../../store/useAppStore';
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
import { mean, COMBO } from '../../lib/gamification';
import { badgeById } from '../../lib/badges';
import { ShareCard } from '../../components/ShareCard';
import { shareCard, shareChallenge } from '../../lib/share';
import { entitled } from '../../config/features';
import { APP_NAME } from '../../constants/brand';
import type { DrillMode } from '../../store/useAppStore';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { RootStackParamList } from '../../navigation/types';

const BEST_LABEL: Record<string, string> = {
  reflex: '⚡ New personal best reflex!',
  fluency: '🎯 New best Fluency Score!',
  combo: '🔥 Longest combo yet!',
};

// Naturalness rating → headline tier (mirrors onboarding's Result screen).
function naturalnessHero(rating: RepFeedback['naturalness_rating']): { label: string; color: string } {
  if (rating === 'natural') return { label: 'Sounded natural ✓', color: colors.success };
  if (rating === 'a_little_off') return { label: 'A little off', color: colors.warning };
  return { label: 'Could sound more natural', color: colors.record };
}

const ISSUE_LABEL: Record<string, string> = {
  wrong_collocation: 'word pairing',
  wrong_preposition: 'preposition',
  literal_translation: 'literal translation',
  too_formal: 'too formal',
  other: 'phrasing',
};

// Pick the most impressive dimension of the rep for the share card.
function repShareContent(
  score: number | null,
  reflexMs: number | null,
  outcome: RepOutcome | null,
  streakCurrent: number
): { eyebrow: string; value: string; unit: string; caption: string; message: string } {
  const streakLine = streakCurrent > 0 ? `${streakCurrent}-day streak 🔥` : APP_NAME;
  const bests = outcome?.newBests ?? [];
  if (bests.includes('reflex') && reflexMs != null) {
    const v = formatReflex(reflexMs);
    return {
      eyebrow: 'New personal best',
      value: v,
      unit: 'reflex time',
      caption: streakLine,
      message: `New personal best — ${v} speaking reflex on ${APP_NAME} ⚡`,
    };
  }
  if (score != null) {
    const isBest = bests.includes('fluency');
    return {
      eyebrow: isBest ? 'New best score' : 'Fluency score',
      value: `${score}`,
      unit: 'fluency score',
      caption: streakLine,
      message: `${isBest ? 'New best — ' : ''}Fluency score ${score} on ${APP_NAME} 🎯`,
    };
  }
  return {
    eyebrow: 'Speaking reflexes',
    value: reflexMs != null ? formatReflex(reflexMs) : APP_NAME,
    unit: reflexMs != null ? 'reflex time' : '',
    caption: streakLine,
    message: `Training my English speaking reflexes on ${APP_NAME}`,
  };
}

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
  const { mode, sessionLength, promptIndex, totalPrompts, audioUri, reflexMs, durationMs, coachCategory } =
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
      promptText: coachCategory
        ? getCategoryPrompt(mode, coachCategory, promptIndex)
        : getPrompt(mode, promptIndex),
      userId: useAppStore.getState().userId,
      subscribed: entitled(useAppStore.getState().isSubscribed, 'unlimited_reps'),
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
    navigation.replace('DrillSession', { mode, sessionLength, promptIndex, coachCategory });
  const goNext = () => {
    if (isLast) navigation.replace('SessionSummary', { mode, repsCompleted: totalPrompts });
    else
      navigation.replace('DrillSession', {
        mode,
        coachCategory,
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
          mode={mode}
          promptIndex={promptIndex}
          coachCategory={coachCategory}
          audioUri={audioUri}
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
  mode,
  promptIndex,
  coachCategory,
  audioUri,
  reflexMs,
  durationMs,
  isSubscribed,
  onUpgrade,
}: {
  result: RepAnalysis;
  mode: DrillMode;
  promptIndex: number;
  coachCategory?: PromptCategory;
  audioUri: string | null;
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
      mode={mode}
      promptIndex={promptIndex}
      coachCategory={coachCategory}
      audioUri={audioUri}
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
  mode,
  promptIndex,
  coachCategory,
  audioUri,
  reflexMs,
  durationMs,
  isSubscribed,
  onUpgrade,
}: {
  transcript: string;
  feedback: RepFeedback | null;
  mode: DrillMode;
  promptIndex: number;
  coachCategory?: PromptCategory;
  audioUri: string | null;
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

  // Side-effect: process the rep once (XP, combo, bests, badges) + capture trend.
  const promptCategory = coachCategory ?? getPromptCategory(mode, promptIndex);
  const resolvedPrompt = coachCategory
    ? getCategoryPrompt(mode, coachCategory, promptIndex)
    : getPrompt(mode, promptIndex);

  const recordedRef = useRef(false);
  const [outcome, setOutcome] = useState<RepOutcome | null>(null);
  const [trend, setTrend] = useState<number | null>(null);
  const [coachTip, setCoachTip] = useState<string | null>(null);
  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    const store = useAppStore.getState();
    const avg = mean(store.scoreHistory);
    const result = store.completeRep({
      score: metrics.score,
      reflexMs,
      fillerCount: feedback?.filler_word_count ?? null,
      hesitation: feedback?.hesitation_estimate ?? null,
      fillerWords: feedback?.filler_words_used ?? [],
      naturalness: feedback?.naturalness_rating ?? null,
      naturalnessIssueCount: feedback?.naturalness_issues?.length ?? 0,
      mode,
      category: promptCategory,
      promptText: resolvedPrompt,
      audioUri,
    });
    setOutcome(result);
    setTrend(avg != null && metrics.score != null ? Math.round(metrics.score - avg) : null);
    // Rare, cooldown-gated micro-coaching tip (Phase 3.4).
    setCoachTip(store.consumeCoachTip());
  }, [metrics.score, reflexMs]);

  const bestReflexMs = useAppStore((s) => s.bestReflexMs);
  const streakCurrent = useAppStore((s) => s.streak.current);
  const fillerSet = useMemo(() => {
    const flagged = (feedback?.filler_words_used ?? []).map((w) => w.toLowerCase());
    return new Set([...DISFLUENCIES, ...flagged]);
  }, [feedback]);

  // Pick the most impressive dimension for the share card.
  const cardRef = useRef<View>(null);
  const share = useMemo(
    () => repShareContent(metrics.score, reflexMs, outcome, streakCurrent),
    [metrics.score, reflexMs, outcome, streakCurrent]
  );

  // Guard against the old function shape (pre-redeploy) lacking naturalness fields.
  const nat = feedback?.naturalness_rating ? naturalnessHero(feedback.naturalness_rating) : null;

  return (
    <View>
      {/* HERO: naturalness — the first thing the user reads */}
      {feedback && nat ? (
        <View style={styles.naturalHero}>
          <Tag label="NATURALNESS" color={colors.text} />
          <AppText variant="title" color={nat.color} style={styles.naturalRating}>
            {nat.label}
          </AppText>

          {feedback.suggested_alternative_phrasing ? (
            <View style={styles.rephrase}>
              <AppText variant="caption" color={colors.textMuted} style={styles.rephraseLabel}>
                A MORE NATURAL WAY TO SAY IT
              </AppText>
              <AppText variant="body" style={styles.rephraseText}>
                "{feedback.suggested_alternative_phrasing}"
              </AppText>
            </View>
          ) : null}

          {(feedback.naturalness_issues?.length ?? 0) > 0 ? (
            <View style={styles.issues}>
              {feedback.naturalness_issues.slice(0, 3).map((iss, i) => (
                <View key={i} style={styles.issueRow}>
                  <AppText variant="body">
                    <AppText variant="body" color={colors.record}>"{iss.said}"</AppText>
                    {'  →  '}
                    <AppText variant="body" color={colors.success}>"{iss.better}"</AppText>
                  </AppText>
                  <AppText variant="caption" color={colors.textFaint}>
                    {ISSUE_LABEL[iss.issue] ?? iss.issue}
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : (
        <View style={styles.naturalHero}>
          <Tag label="NATURALNESS" color={colors.text} />
          <AppText variant="body" color={colors.textMuted} style={styles.naturalRating}>
            The naturalness coach didn't respond this time — your transcript and stats are below.
          </AppText>
        </View>
      )}

      {/* Encouragement */}
      {feedback?.encouragement_note ? (
        <View style={styles.noteCard}>
          <AppText variant="body">{feedback.encouragement_note}</AppText>
        </View>
      ) : null}

      {/* Micro-coaching tip — rare */}
      {coachTip ? (
        <View style={styles.coachCard}>
          <AppText variant="label" color={colors.accent}>
            💡 Coach
          </AppText>
          <AppText variant="body" style={styles.coachText}>
            {coachTip}
          </AppText>
        </View>
      ) : null}

      {/* Game layer — personal-best / combo / badge celebrations */}
      {outcome ? <CelebrationStack outcome={outcome} /> : null}

      {/* Supporting stats — present but secondary */}
      <View style={styles.statsCard}>
        <View style={styles.statsTop}>
          <AppText variant="label" color={colors.textMuted}>
            Fluency {metrics.score ?? '—'}
            {trend != null ? (trend >= 0 ? `  ▲+${trend}` : `  ▼${trend}`) : ''}
          </AppText>
          {outcome ? <RewardPill label={`+${outcome.xpGained} XP`} /> : null}
        </View>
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
      </View>

      <View style={styles.shareRow}>
        <Button
          label="📤  Share"
          variant="secondary"
          onPress={() => shareCard(cardRef, share.message)}
          style={styles.shareBtnHalf}
        />
        <Button
          label="🏆  Challenge"
          variant="secondary"
          onPress={() =>
            shareChallenge({
              mode,
              promptIndex,
              promptText: resolvedPrompt,
              score: metrics.score,
            })
          }
          style={styles.shareBtnHalf}
        />
      </View>

      {/* Off-screen branded share template */}
      <View style={styles.offscreen} pointerEvents="none">
        <ShareCard
          ref={cardRef}
          eyebrow={share.eyebrow}
          value={share.value}
          unit={share.unit}
          caption={share.caption}
        />
      </View>

      {/* Transcript with fillers highlighted */}
      {transcript ? (
        <View style={styles.transcriptCard}>
          <AppText variant="caption" color={colors.textFaint}>
            WHAT YOU SAID
          </AppText>
          <HighlightedTranscript transcript={transcript} fillerSet={fillerSet} />
        </View>
      ) : null}
    </View>
  );
}

// --- Gamification celebration UI ---------------------------------------

type Tone = 'accent' | 'success' | 'muted';

function useEntrance() {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, useNativeDriver: true, friction: 6, tension: 80 }).start();
  }, [v]);
  return {
    opacity: v,
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
  };
}

function RewardPill({ label }: { label: string }) {
  const anim = useEntrance();
  return (
    <Animated.View style={[styles.rewardPill, anim]}>
      <AppText variant="label" color={colors.accent}>
        {label}
      </AppText>
    </Animated.View>
  );
}

function CelebrationBanner({ text, tone }: { text: string; tone: Tone }) {
  const anim = useEntrance();
  const bg = tone === 'success' ? colors.successSoft : tone === 'muted' ? colors.surfaceAlt : colors.accentSoft;
  const fg = tone === 'success' ? colors.success : tone === 'muted' ? colors.textMuted : colors.accent;
  return (
    <Animated.View style={[styles.celebrationBanner, { backgroundColor: bg }, anim]}>
      <AppText variant="label" color={fg}>
        {text}
      </AppText>
    </Animated.View>
  );
}

function CelebrationStack({ outcome }: { outcome: RepOutcome }) {
  const items: { key: string; text: string; tone: Tone }[] = [];
  if (outcome.combo >= COMBO.threshold) {
    items.push({ key: 'combo', text: `🔥 ${outcome.combo} clean in a row!`, tone: 'accent' });
  } else if (outcome.comboBroken) {
    items.push({ key: 'combo-broken', text: 'Combo broken — no worries, next one 👇', tone: 'muted' });
  }
  outcome.newBests.forEach((b) =>
    items.push({ key: `best-${b}`, text: BEST_LABEL[b], tone: 'accent' })
  );
  outcome.newBadges.forEach((id) => {
    const def = badgeById(id);
    if (def) items.push({ key: `badge-${id}`, text: `${def.emoji} Badge earned — ${def.title}`, tone: 'success' });
  });

  if (items.length === 0) return null;
  return (
    <View style={styles.celebration}>
      {items.map((it) => (
        <CelebrationBanner key={it.key} text={it.text} tone={it.tone} />
      ))}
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

  naturalHero: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  naturalRating: {
    marginTop: spacing.xs,
  },
  rephrase: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  rephraseLabel: {
    letterSpacing: 0.5,
  },
  rephraseText: {
    lineHeight: 22,
  },
  issues: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  issueRow: {
    gap: 2,
  },
  statsCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.md,
  },
  statsTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },

  shareRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  shareBtnHalf: {
    flex: 1,
  },
  offscreen: {
    position: 'absolute',
    top: -10000,
    left: 0,
  },
  celebration: {
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  celebrationBanner: {
    borderRadius: radius.md,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
  },
  hero: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rewardPill: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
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
  coachCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  coachText: {
    marginTop: spacing.xs,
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
