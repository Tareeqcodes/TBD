import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Speech from 'expo-speech';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Tag, Icon, type IconName } from '../../components';
import { colors, fonts, radius, shadows, spacing, typography, useThemedStyles } from '../../theme';
import { speechTag } from '../../constants/languages';
import { useAppStore, type RepOutcome } from '../../store/useAppStore';
import { analyzeRep } from '../../services/repAnalysis';
import { persistRecording } from '../../services/audioRetention';
import { logEvent } from '../../services/analytics';
import { haptics } from '../../lib/haptics';
import {
  reflexScore,
  flowWpm,
  flowScore,
  smoothnessScore,
  fluencyScore,
  formatReflex,
  scoreTier,
} from '../../lib/metrics';
import { COMBO } from '../../lib/gamification';
import { badgeById } from '../../lib/badges';
import { normalizePhrase } from '../../lib/phrasingMemory';
import { ShareCard } from '../../components/ShareCard';
import { shareCard, shareChallenge } from '../../lib/share';
import { entitled } from '../../config/features';
import { APP_NAME } from '../../constants/brand';
import type { DrillMode, Language } from '../../store/useAppStore';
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

// Lead the share card with naturalness (the product); fall back to speed.
function repShareContent(
  feedback: RepFeedback | null,
  score: number | null,
  reflexMs: number | null,
  outcome: RepOutcome | null,
  streakCurrent: number
): { eyebrow: string; value: string; unit: string; caption: string; message: string } {
  const streakLine = streakCurrent > 0 ? `${streakCurrent}-day streak 🔥` : APP_NAME;
  if (feedback?.naturalness_rating) {
    const n = feedback.naturalness_issues?.length ?? 0;
    if (n > 0) {
      return {
        eyebrow: 'Naturalness',
        value: `${n}`,
        unit: n === 1 ? 'phrasing learned' : 'phrasings learned',
        caption: streakLine,
        message: `Learned ${n} more natural way${n === 1 ? '' : 's'} to say things on ${APP_NAME} 🗣️`,
      };
    }
    return {
      eyebrow: 'Naturalness',
      value: 'Natural',
      unit: 'nailed it',
      caption: streakLine,
      message: `Sounded natural on ${APP_NAME} 🗣️`,
    };
  }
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

// Rebuilt per theme by the root screen; child components read the current value
// (React renders the parent — and this reassignment — before its children).
let styles: ReturnType<typeof makeStyles>;

export function FeedbackScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const {
    mode,
    sessionLength,
    promptIndex,
    totalPrompts,
    promptText,
    category,
    audioUri,
    reflexMs,
    durationMs,
    usedHint,
    coachCategory,
    ritual,
    customPrompts,
  } = route.params;
  const isLast = promptIndex + 1 >= totalPrompts;
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const handsFree = useAppStore((s) => s.handsFreeModeEnabled);
  const feedbackLang = useAppStore((s) => s.activeLanguage);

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
      promptText,
      category,
      userId: useAppStore.getState().userId,
      subscribed: entitled(useAppStore.getState().isSubscribed, 'unlimited_reps'),
    }).then((result) => {
      setState({ kind: 'analysis', result });
      if (result.status === 'rep_limit') logEvent('paywall_hit', { source: 'rep_cap' });
    });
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
  const playLabel = status.playing ? 'Pause' : status.didJustFinish ? 'Replay' : 'Play your recording';
  const playIcon = status.playing ? 'pause' : status.didJustFinish ? 'rotate-ccw' : 'play';

  const tryAgain = () =>
    navigation.replace('DrillSession', {
      mode,
      sessionLength,
      promptIndex,
      coachCategory,
      ritual,
      customPrompts,
    });
  const goNext = () => {
    if (isLast) navigation.replace('SessionSummary', { mode, repsCompleted: totalPrompts });
    else
      navigation.replace('DrillSession', {
        mode,
        coachCategory,
        ritual,
        customPrompts,
        sessionLength,
        promptIndex: promptIndex + 1,
      });
  };

  // Feature 2 — hands-free: once feedback resolves, read the short encouragement
  // note aloud (never the full naturalness detail), then auto-advance after a
  // brief pause so a full warm-up runs without touching the screen.
  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;
  useEffect(() => {
    if (!handsFree || state.kind !== 'analysis') return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const advance = () => {
      if (cancelled) return;
      cancelled = true;
      goNextRef.current();
    };
    const scheduleAdvance = (delay: number) => {
      timers.push(setTimeout(advance, delay));
    };

    const note =
      state.result.status === 'ok' && state.result.feedback
        ? state.result.feedback.encouragement_note
        : '';

    if (note) {
      try {
        Speech.stop();
        Speech.speak(note, {
          rate: 0.98,
          language: speechTag(feedbackLang),
          onDone: () => {
            scheduleAdvance(1500);
          },
          onError: () => {
            scheduleAdvance(3000);
          },
        });
        scheduleAdvance(12000); // safety: advance even if no TTS callback fires
      } catch {
        scheduleAdvance(3000);
      }
    } else {
      scheduleAdvance(3000);
    }

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      Speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handsFree, state.kind]);

  return (
    <Screen scroll>
      {/* Playback — never blocked on the APIs */}
      {audioUri ? (
        <View style={styles.playback}>
          <Button label={playLabel} icon={playIcon} variant="secondary" onPress={togglePlay} />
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
          promptText={promptText}
          category={category}
          audioUri={audioUri}
          reflexMs={reflexMs}
          durationMs={durationMs}
          usedHint={usedHint}
          isSubscribed={isSubscribed}
          onUpgrade={() => navigation.navigate('Paywall')}
        />
      )}

      <View style={styles.footer}>
        {audioUri ? (
          <Button label="Try this prompt again" icon="rotate-ccw" variant="secondary" onPress={tryAgain} />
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
  promptText,
  category,
  audioUri,
  reflexMs,
  durationMs,
  usedHint,
  isSubscribed,
  onUpgrade,
}: {
  result: RepAnalysis;
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  category: string;
  audioUri: string | null;
  reflexMs: number | null;
  durationMs: number;
  usedHint?: boolean;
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
      promptText={promptText}
      category={category}
      audioUri={audioUri}
      reflexMs={reflexMs}
      durationMs={durationMs}
      usedHint={usedHint}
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
  promptText,
  category,
  audioUri,
  reflexMs,
  durationMs,
  usedHint,
  isSubscribed,
  onUpgrade,
}: {
  transcript: string;
  feedback: RepFeedback | null;
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  category: string;
  audioUri: string | null;
  reflexMs: number | null;
  durationMs: number;
  usedHint?: boolean;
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

  const recordedRef = useRef(false);
  const [outcome, setOutcome] = useState<RepOutcome | null>(null);
  const [coachTip, setCoachTip] = useState<string | null>(null);
  const [showTranscript, setShowTranscript] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    let cancelled = false;
    (async () => {
      // Move the recording into durable storage so Before/After survives the OS
      // clearing the cache. Best-effort — falls back to the cache uri.
      const durableUri = audioUri ? await persistRecording(audioUri) : null;
      if (cancelled) return;
      const store = useAppStore.getState();
      const result = store.completeRep({
        score: metrics.score,
        reflexMs,
        fillerCount: feedback?.filler_word_count ?? null,
        hesitation: feedback?.hesitation_estimate ?? null,
        fillerWords: feedback?.filler_words_used ?? [],
        naturalness: feedback?.naturalness_rating ?? null,
        naturalnessIssueCount: feedback?.naturalness_issues?.length ?? 0,
        usedHint: usedHint ?? false,
        mode,
        category,
        promptText,
        audioUri: durableUri,
      });
      setOutcome(result);
      // Fold this rep's naturalness issues into the local phrasing memory.
      store.recordRepPhrasings(feedback?.naturalness_issues ?? []);
      // Celebrate a personal best or badge with a success buzz.
      if (result.newBests.length > 0 || result.newBadges.length > 0) haptics.success();
      logEvent('rep_completed', {
        mode,
        category,
        score: metrics.score,
        reflexMs,
        naturalness: feedback?.naturalness_rating ?? null,
        issues: feedback?.naturalness_issues?.length ?? 0,
      });
      // Rare, cooldown-gated micro-coaching tip (Phase 3.4).
      setCoachTip(store.consumeCoachTip());
    })();
    return () => {
      cancelled = true;
    };
  }, [metrics.score, reflexMs]);

  const bestReflexMs = useAppStore((s) => s.byLang[s.activeLanguage].bestReflexMs);
  const streakCurrent = useAppStore((s) => s.streak.current);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  // Phrasing memory → "seen before" counts for this rep's issue phrases.
  const phrasingMemory = useAppStore((s) => s.phrasings);
  const seenCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of phrasingMemory) m.set(normalizePhrase(p.said), p.count);
    return m;
  }, [phrasingMemory]);
  const fillerSet = useMemo(() => {
    const flagged = (feedback?.filler_words_used ?? []).map((w) => w.toLowerCase());
    return new Set([...DISFLUENCIES, ...flagged]);
  }, [feedback]);

  // Pick the most impressive dimension for the share card.
  const cardRef = useRef<View>(null);
  const share = useMemo(
    () => repShareContent(feedback, metrics.score, reflexMs, outcome, streakCurrent),
    [feedback, metrics.score, reflexMs, outcome, streakCurrent]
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

          {(() => {
            const n = feedback.naturalness_issues?.length ?? 0;
            return (
              <View style={[styles.fixChip, { backgroundColor: n > 0 ? colors.warningSoft : colors.successSoft }]}>
                <Icon
                  name={n > 0 ? 'tool' : 'check'}
                  size={13}
                  color={n > 0 ? colors.warning : colors.success}
                />
                <AppText variant="label" color={n > 0 ? colors.warning : colors.success}>
                  {n > 0 ? `${n} phrasing${n === 1 ? '' : 's'} to fix` : 'All natural'}
                </AppText>
              </View>
            );
          })()}

          {feedback.suggested_alternative_phrasing ? (
            <View style={styles.rephrase}>
              <AppText variant="caption" color={colors.textMuted} style={styles.rephraseLabel}>
                A MORE NATURAL WAY TO SAY IT
              </AppText>
              <AppText variant="body" style={styles.rephraseText}>
                "{feedback.suggested_alternative_phrasing}"
              </AppText>
              {/* Feature 4: hear the natural rephrasing spoken (compare with your
                  own recording above). Tap-to-play only — never auto-plays. */}
              <HearItButton
                text={feedback.suggested_alternative_phrasing}
                language={activeLanguage}
              />
            </View>
          ) : null}

          {(feedback.naturalness_issues?.length ?? 0) > 0 ? (
            <View style={styles.issues}>
              {feedback.naturalness_issues.slice(0, 3).map((iss, i) => {
                const seen = seenCounts.get(normalizePhrase(iss.said)) ?? 0;
                return (
                  <View key={i} style={styles.issueRow}>
                    <AppText variant="body">
                      <AppText variant="body" color={colors.textFaint} style={styles.saidStrike}>
                        "{iss.said}"
                      </AppText>
                      {'  →  '}
                      <AppText variant="body" color={colors.text} style={styles.betterPhrase}>
                        "{iss.better}"
                      </AppText>
                    </AppText>
                    <View style={styles.issueMeta}>
                      <AppText variant="caption" color={colors.textFaint}>
                        {ISSUE_LABEL[iss.issue] ?? iss.issue}
                      </AppText>
                      {seen > 1 ? (
                        <AppText variant="caption" color={colors.textFaint}>
                          ↩ seen before ({seen}x)
                        </AppText>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          {feedback.encouragement_note ? (
            <AppText variant="body" color={colors.textMuted} style={styles.heroNote}>
              {feedback.encouragement_note}
            </AppText>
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

      {/* Game layer — personal-best / combo / badge celebrations */}
      {outcome ? <CelebrationStack outcome={outcome} /> : null}

      {/* Reflex — the one headline metric, as a single mono line, no card */}
      <AppText variant="label" color={colors.textMuted} mono style={styles.reflexLine}>
        Reflex {formatReflex(reflexMs)}
        {bestReflexMs != null ? `   ·   best ${formatReflex(bestReflexMs)}` : ''}
      </AppText>

      {/* Everything else (fluency, flow, smoothness, fillers, XP) is secondary */}
      <Pressable onPress={() => setShowDetails((v) => !v)} style={styles.transcriptToggle}>
        <AppText variant="label" color={colors.textMuted}>
          {showDetails ? 'Hide details' : 'Show details'}
        </AppText>
        <Icon
          name={showDetails ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={colors.textMuted}
        />
      </Pressable>

      {showDetails ? (
        <View style={styles.detailsSection}>
          <View style={styles.statsCard}>
            <View style={styles.statsTop}>
              <AppText variant="label" color={colors.textMuted}>
                Fluency {metrics.score ?? '—'}
              </AppText>
              {outcome ? <RewardPill label={`+${outcome.xpGained} XP`} /> : null}
            </View>
            <View style={styles.dials}>
              <Dial
                icon="activity"
                label="Flow"
                value={metrics.wpm != null ? `${metrics.wpm}` : '—'}
                sub="wpm"
                score={metrics.dials.flow}
                color={colors.accent}
              />
              <Dial
                icon="target"
                label="Smooth"
                value={feedback ? feedback.hesitation_estimate : '—'}
                sub={feedback ? `${feedback.filler_word_count} fillers` : 'pending'}
                score={metrics.dials.smoothness}
                color={colors.warning}
              />
            </View>
          </View>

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
        </View>
      ) : null}

      <View style={styles.shareRow}>
        <Button
          label="Share"
          icon="share-2"
          variant="secondary"
          onPress={() => shareCard(cardRef, share.message)}
          style={styles.shareBtnHalf}
        />
        <Button
          label="Challenge"
          icon="award"
          variant="secondary"
          onPress={() =>
            shareChallenge({
              mode,
              promptIndex,
              promptText,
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

      {/* Transcript — tucked behind a toggle to keep the screen light */}
      {transcript ? (
        <View>
          <Pressable onPress={() => setShowTranscript((v) => !v)} style={styles.transcriptToggle}>
            <AppText variant="label" color={colors.textMuted}>
              {showTranscript ? 'Hide transcript' : 'Show transcript'}
            </AppText>
            <Icon
              name={showTranscript ? 'chevron-up' : 'chevron-down'}
              size={16}
              color={colors.textMuted}
            />
          </Pressable>
          {showTranscript ? (
            <View style={styles.transcriptCard}>
              <HighlightedTranscript
                transcript={transcript}
                fillerSet={fillerSet}
                issuePhrases={(feedback?.naturalness_issues ?? []).map((iss) => iss.said)}
              />
            </View>
          ) : null}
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
  icon: IconName;
  label: string;
  value: string;
  sub: string;
  score: number | null;
  color: string;
}) {
  return (
    <View style={styles.dial}>
      <View style={styles.dialLabelRow}>
        <Icon name={icon} size={13} color={color} />
        <AppText variant="caption" color={colors.textMuted}>
          {label}
        </AppText>
      </View>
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

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function HighlightedTranscript({
  transcript,
  fillerSet,
  issuePhrases,
}: {
  transcript: string;
  fillerSet: Set<string>;
  issuePhrases: string[];
}) {
  // Highlight flagged naturalness phrases (warning) + fillers (red) inline.
  const issues = Array.from(new Set(issuePhrases.map((p) => p.trim()).filter((p) => p.length > 1))).sort(
    (a, b) => b.length - a.length
  );
  const issueLower = new Set(issues.map((p) => p.toLowerCase()));
  const fillers = Array.from(fillerSet).filter(Boolean);
  const alts = [...issues.map(escapeRe), ...fillers.map((w) => `\\b${escapeRe(w)}\\b`)];

  if (alts.length === 0) {
    return <Text style={[typography.body, styles.transcriptText]}>{transcript}</Text>;
  }

  const re = new RegExp(`(${alts.join('|')})`, 'gi');
  const parts = transcript.split(re);
  return (
    <Text style={[typography.body, styles.transcriptText]}>
      {parts.map((seg, i) => {
        const low = (seg ?? '').toLowerCase().trim();
        const isIssue = issueLower.has(low);
        const isFiller = !isIssue && fillerSet.has(low.replace(/[^a-z']/g, ''));
        return (
          <Text key={i} style={isIssue ? styles.issuePhrase : isFiller ? styles.filler : undefined}>
            {seg}
          </Text>
        );
      })}
    </Text>
  );
}

// Feature 4 — a compact play/stop button that reads the natural rephrasing
// aloud via TTS so the user can compare it with their own recording. Degrades
// silently if TTS is unavailable (the button just resets its label).
function HearItButton({ text, language }: { text: string; language: Language }) {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => () => { Speech.stop(); }, []);

  const toggle = () => {
    if (speaking) {
      Speech.stop();
      setSpeaking(false);
      return;
    }
    try {
      setSpeaking(true);
      Speech.speak(text, {
        language: speechTag(language),
        rate: 0.98,
        onDone: () => setSpeaking(false),
        onStopped: () => setSpeaking(false),
        onError: () => setSpeaking(false),
      });
    } catch {
      setSpeaking(false);
    }
  };

  return (
    <Pressable
      onPress={toggle}
      accessibilityRole="button"
      accessibilityLabel={speaking ? 'Stop' : 'Hear the natural version spoken'}
      style={styles.hearBtn}
    >
      <Icon name={speaking ? 'square' : 'play'} size={14} color={colors.accent} />
      <AppText variant="label" color={colors.accent}>
        {speaking ? 'Stop' : 'Hear it spoken'}
      </AppText>
    </Pressable>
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

const makeStyles = () => StyleSheet.create({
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.sm,
    ...shadows.md,
  },
  heroNote: {
    marginTop: spacing.xs,
    lineHeight: 21,
  },
  transcriptToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  reflexLine: {
    marginTop: spacing.lg,
    textAlign: 'center',
  },
  detailsSection: {
    gap: spacing.md,
  },
  naturalRating: {
    marginTop: spacing.xs,
  },
  fixChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    marginTop: spacing.xs,
  },
  saidStrike: {
    textDecorationLine: 'line-through',
  },
  betterPhrase: {
    fontFamily: fonts.medium,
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
  hearBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.accent,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 1,
    marginTop: spacing.sm,
  },
  issues: {
    marginTop: spacing.sm,
    gap: spacing.sm,
  },
  issueRow: {
    gap: 2,
  },
  issueMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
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
  dialLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
  transcriptText: {
    color: colors.text,
    marginTop: spacing.sm,
  },
  filler: {
    color: colors.record,
    backgroundColor: 'rgba(219,79,87,0.12)',
    fontWeight: '700',
  },
  issuePhrase: {
    color: colors.warning,
    backgroundColor: colors.warningSoft,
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
