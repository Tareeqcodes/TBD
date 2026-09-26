import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Icon } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { speak, stopSpeech } from '../../services/speech';
import { useAppStore } from '../../store/useAppStore';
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
} from '../../lib/metrics';
import { entitled } from '../../config/features';
import { CATEGORY_LABELS, type PromptCategory } from '../../constants/prompts';
import type { DrillMode, Language, RepOutcome } from '../../store/useAppStore';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Feedback'>;

type State = { kind: 'loading' } | { kind: 'analysis'; result: RepAnalysis };

const LOADING_MESSAGES = [
  'Listening back to your rep…',
  'Reading the transcript…',
  'Scoring your reflex…',
];

// Peach highlight for the said phrase inside the transcript (matches 5b).
const PEACH = '#FFE2D4';

// How long the auto-advance pill takes to fill in hands-free mode.
// Hands-free pacing. The countdown only starts AFTER the spoken rephrasing
// finishes, so this is pure reading time on top of playback — not a race
// against it.
const AUTO_ADVANCE_MS = 5000;
/** Don't hold hands-free forever if TTS never reports it finished. */
const MAX_SPEECH_HOLD_MS = 12000;

// Rebuilt per theme by the root screen; child components read the current value.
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
    sessionSeed,
  } = route.params;
  const isLast = promptIndex + 1 >= totalPrompts;
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const handsFree = useAppStore((s) => s.handsFreeModeEnabled);
  const feedbackLang = useAppStore((s) => s.activeLanguage);
  // Snapshot the previous best BEFORE completeRep runs — used to render the
  // "You were hesitating for X earlier" line on a personal-best rep.
  const prevBestReflex = useRef<number | null>(
    useAppStore.getState().byLang[useAppStore.getState().activeLanguage].bestReflexMs
  ).current;

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const [state, setState] = useState<State>(
    audioUri
      ? { kind: 'loading' }
      : { kind: 'analysis', result: { status: 'error', message: 'no_audio' } }
  );
  const [loadingMsg, setLoadingMsg] = useState(LOADING_MESSAGES[0]);
  // Pause the auto-advance (hands-free).
  const [paused, setPaused] = useState(false);
  // True while the natural rephrasing is still being read aloud — holds the
  // hands-free countdown so it can't advance mid-sentence.
  const [holdForSpeech, setHoldForSpeech] = useState(false);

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
    }).then(async (result) => {
      setState({ kind: 'analysis', result });
      if (result.status === 'rep_limit') logEvent('paywall_hit', { source: 'rep_cap' });
      // Network/analysis failure → queue for background re-scoring.
      if (result.status === 'error' && result.message !== 'no_audio' && audioUri) {
        const durableUri = await persistRecording(audioUri).catch(() => audioUri);
        useAppStore.getState().enqueuePendingRep({
          language: feedbackLang,
          audioUri: durableUri ?? audioUri,
          promptText,
          mode,
          category,
          reflexMs,
          durationMs,
          usedHint: usedHint ?? false,
          ritual: ritual ?? false,
        });
      }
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

  const goNext = () => {
    stopSpeech();
    if (isLast) navigation.replace('SessionSummary', { mode, repsCompleted: totalPrompts });
    else
      navigation.replace('DrillSession', {
        mode,
        coachCategory,
        ritual,
        customPrompts,
        sessionLength,
        promptIndex: promptIndex + 1,
        sessionSeed,
      });
  };
  const goNextRef = useRef(goNext);
  goNextRef.current = goNext;

  // Auto-play the natural rephrasing when analysis lands in hands-free mode —
  // hearing how it should sound is the whole point of hands-free. The
  // auto-advance countdown is HELD until this finishes: a fixed timer used to
  // cut the sentence off mid-playback and jump to the next cue.
  useEffect(() => {
    if (!handsFree || state.kind !== 'analysis') return;
    if (state.result.status !== 'ok' || !state.result.feedback) return;
    const alt = state.result.feedback.suggested_alternative_phrasing;
    if (!alt) return;
    stopSpeech();
    setHoldForSpeech(true);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      setHoldForSpeech(false);
    };
    void speak(alt, { language: feedbackLang, onDone: release });
    // Safety net: never strand hands-free if TTS never reports back.
    const guard = setTimeout(release, MAX_SPEECH_HOLD_MS);
    return () => {
      clearTimeout(guard);
      release();
      stopSpeech();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handsFree, state.kind]);

  const promptCat = category as PromptCategory;
  const setLabel =
    coachCategory
      ? `${CATEGORY_LABELS[coachCategory as PromptCategory] ?? 'SET'} · REP ${promptIndex + 1} / ${totalPrompts}`.toUpperCase()
      : ritual
        ? `MORNING · REP ${promptIndex + 1} / ${totalPrompts}`
        : CATEGORY_LABELS[promptCat]
          ? `${CATEGORY_LABELS[promptCat]} · REP ${promptIndex + 1} / ${totalPrompts}`.toUpperCase()
          : `REP ${promptIndex + 1} / ${totalPrompts}`;

  return (
    <Screen>
      {/* Header — set/rep. Streak intentionally omitted per redesign. */}
      <View style={styles.header}>
        <AppText variant="caption" color={colors.textMuted} mono style={styles.setLabel}>
          {setLabel}
        </AppText>
      </View>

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
          player={player}
          status={status}
          reflexMs={reflexMs}
          durationMs={durationMs}
          usedHint={usedHint}
          ritual={ritual}
          prevBestReflex={prevBestReflex}
          isSubscribed={isSubscribed}
          onUpgrade={() => navigation.navigate('Paywall')}
        />
      )}

      <View style={styles.footerSpacer} />

      {/* Auto-advance bar — pause + Next cue (fills in hands-free). */}
      <AdvanceBar
        canAdvance={state.kind === 'analysis'}
        handsFree={handsFree}
        paused={paused}
        holdAuto={holdForSpeech}
        onTogglePause={() => setPaused((p) => !p)}
        onAdvance={() => goNextRef.current()}
        finishing={isLast}
      />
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
  player,
  status,
  reflexMs,
  durationMs,
  usedHint,
  ritual,
  prevBestReflex,
  isSubscribed,
  onUpgrade,
}: {
  result: RepAnalysis;
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  category: string;
  audioUri: string | null;
  player: ReturnType<typeof useAudioPlayer>;
  status: ReturnType<typeof useAudioPlayerStatus>;
  reflexMs: number | null;
  durationMs: number;
  usedHint?: boolean;
  ritual?: boolean;
  prevBestReflex: number | null;
  isSubscribed: boolean;
  onUpgrade: () => void;
}) {
  if (result.status === 'no_speech') {
    return (
      <Notice
        title="Didn't catch that"
        body="We couldn't hear speech in that one — give it another go. It won't count against your streak."
      />
    );
  }
  if (result.status === 'rep_limit') {
    return (
      <View>
        <Notice
          title="That's today's free reps"
          body="Come back tomorrow for more — or go unlimited to keep drilling now and unlock your full coaching detail."
        />
        <Button label="See options" onPress={onUpgrade} style={styles.upgradeBtn} />
      </View>
    );
  }
  if (result.status === 'error') {
    if (result.message === 'no_audio' || result.reason === 'no_audio') {
      return <Notice title="Analysis unavailable" body="No recording to analyze." />;
    }
    // Only claim "offline" when the request genuinely never got out. A server
    // -side failure gets named, so it's fixable instead of mysterious.
    if (result.reason === 'network') {
      return (
        <Notice
          title="Saved — we'll score this"
          body="Looks like you're offline. Your rep is safe; we'll score it in the background and it'll show up in your Phrasebook automatically."
        />
      );
    }
    return (
      <Notice
        title="Couldn't score this one"
        body={`Your rep is saved and we'll retry it in the background. The server said: ${result.message}`}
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
      player={player}
      status={status}
      reflexMs={reflexMs}
      durationMs={durationMs}
      usedHint={usedHint}
      ritual={ritual}
      prevBestReflex={prevBestReflex}
      isSubscribed={isSubscribed}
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
  player,
  status,
  reflexMs,
  durationMs,
  usedHint,
  ritual,
  prevBestReflex,
}: {
  transcript: string;
  feedback: RepFeedback | null;
  mode: DrillMode;
  promptIndex: number;
  promptText: string;
  category: string;
  audioUri: string | null;
  player: ReturnType<typeof useAudioPlayer>;
  status: ReturnType<typeof useAudioPlayerStatus>;
  reflexMs: number | null;
  durationMs: number;
  usedHint?: boolean;
  ritual?: boolean;
  prevBestReflex: number | null;
  isSubscribed: boolean;
}) {
  // Pure metric computation (still used to score the rep in the store).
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
  useEffect(() => {
    if (recordedRef.current) return;
    recordedRef.current = true;
    let cancelled = false;
    (async () => {
      const durableUri = audioUri ? await persistRecording(audioUri) : null;
      if (cancelled) return;
      const store = useAppStore.getState();
      const res = store.completeRep({
        score: metrics.score,
        reflexMs,
        fillerCount: feedback?.filler_word_count ?? null,
        hesitation: feedback?.hesitation_estimate ?? null,
        fillerWords: feedback?.filler_words_used ?? [],
        naturalness: feedback?.naturalness_rating ?? null,
        naturalnessIssueCount: feedback?.naturalness_issues?.length ?? 0,
        usedHint: usedHint ?? false,
        ritual: ritual ?? false,
        mode,
        category,
        promptText,
        audioUri: durableUri,
      });
      setOutcome(res);
      store.recordRepPhrasings(feedback?.naturalness_issues ?? []);
      if (res.newBests.length > 0 || res.newBadges.length > 0) haptics.success();
      logEvent('rep_completed', {
        mode,
        category,
        score: metrics.score,
        reflexMs,
        naturalness: feedback?.naturalness_rating ?? null,
        issues: feedback?.naturalness_issues?.length ?? 0,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [metrics.score, reflexMs]);

  const isPB = outcome?.newBests.includes('reflex') ?? false;
  const bestReflex = useAppStore((s) => s.byLang[s.activeLanguage].bestReflexMs);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  // The single lead issue we highlight inline (matches 5b: one peach highlight
  // in the transcript + one lime "Say ..." pill).
  const leadIssue = feedback?.naturalness_issues?.[0] ?? null;

  // Sub-line under the big reflex number.
  const reflexSub = (() => {
    if (reflexMs == null) return null;
    if (isPB && prevBestReflex != null && prevBestReflex > reflexMs) {
      return (
        <AppText style={styles.heroSub} color="rgba(253,251,244,0.9)">
          from cue to first word. You were hesitating for{' '}
          <Text style={styles.heroStrike}>{formatReflex(prevBestReflex)}</Text> earlier.
        </AppText>
      );
    }
    if (isPB) {
      return (
        <AppText style={styles.heroSub} color="rgba(253,251,244,0.9)">
          from cue to first word. Your fastest yet.
        </AppText>
      );
    }
    if (bestReflex != null && bestReflex !== reflexMs) {
      return (
        <AppText style={styles.heroSub} color="rgba(253,251,244,0.9)">
          from cue to first word. Best: {formatReflex(bestReflex)}.
        </AppText>
      );
    }
    return (
      <AppText style={styles.heroSub} color="rgba(253,251,244,0.9)">
        from cue to first word.
      </AppText>
    );
  })();

  const togglePlay = () => {
    if (!audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };
  const audioDur =
    status.isLoaded && status.duration > 0 ? `${status.duration.toFixed(1)}s` : null;

  return (
    <View>
      {/* Reflex hero — ink card with corner lime glow. PB pill only when personal best. */}
      <View style={styles.hero}>
        <View style={styles.heroBlob} pointerEvents="none" />
        <View style={styles.heroInner}>
          {isPB ? (
            <View style={styles.pbPill}>
              <AppText variant="caption" color={colors.onLime} style={styles.pbText}>
                PERSONAL BEST
              </AppText>
            </View>
          ) : (
            <AppText variant="caption" color="rgba(253,251,244,0.55)" mono style={styles.pbLabel}>
              REFLEX
            </AppText>
          )}
          <AppText style={styles.heroNum}>{formatReflex(reflexMs)}</AppText>
          {reflexSub}
        </View>
      </View>

      {/* WHAT YOU SAID — transcript with the lead issue highlighted + lime "Say" pill. */}
      {transcript ? (
        <View style={styles.saidCard}>
          <View style={styles.saidTop}>
            <AppText variant="caption" color={colors.textMuted} style={styles.saidLabel}>
              WHAT YOU SAID
            </AppText>
            {audioUri ? (
              <Pressable
                onPress={togglePlay}
                accessibilityRole="button"
                accessibilityLabel={status.playing ? 'Pause your recording' : 'Play your recording'}
                hitSlop={8}
                style={styles.playRow}
              >
                <Icon name={status.playing ? 'pause' : 'play'} size={13} color={colors.text} />
                <AppText variant="caption" color={colors.text} style={styles.playDur}>
                  {audioDur ?? '—'}
                </AppText>
              </Pressable>
            ) : null}
          </View>
          <HighlightedTranscript transcript={transcript} highlight={leadIssue?.said ?? null} />
          {leadIssue?.better ? (
            <View style={styles.correctionPill}>
              <AppText variant="body" color={colors.onLime} style={styles.correctionText}>
                Say "{leadIssue.better}"
              </AppText>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* If the coach didn't return anything, still show the alt (design-safe fallback). */}
      {!leadIssue && feedback?.suggested_alternative_phrasing ? (
        <View style={[styles.saidCard, { marginTop: spacing.md }]}>
          <AppText variant="caption" color={colors.textMuted} style={styles.saidLabel}>
            SAY IT LIKE THIS
          </AppText>
          <AppText variant="body" style={styles.correctionInline}>
            "{feedback.suggested_alternative_phrasing}"
          </AppText>
        </View>
      ) : null}
    </View>
  );
}

// Highlight the first `said`-issue phrase in peach, in-line inside the transcript.
function HighlightedTranscript({
  transcript,
  highlight,
}: {
  transcript: string;
  highlight: string | null;
}) {
  const parts = useMemo(() => {
    if (!highlight) return [{ text: transcript, hit: false }];
    const re = new RegExp(`(${highlight.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i');
    return transcript.split(re).map((seg) => ({ text: seg, hit: seg.toLowerCase() === highlight.toLowerCase() }));
  }, [transcript, highlight]);
  return (
    <AppText variant="body" style={styles.transcript}>
      {parts.map((p, i) =>
        p.hit ? (
          <Text key={i} style={styles.hit}>
            {p.text}
          </Text>
        ) : (
          <Text key={i}>{p.text}</Text>
        )
      )}
    </AppText>
  );
}

// Bottom auto-advance bar: pause square + Next cue pill. In hands-free the pill
// fills with lime over ~4s then auto-fires; label transitions to "Here we go"
// near the end. In non-hands-free it's a static tap-to-advance pill.
function AdvanceBar({
  canAdvance,
  handsFree,
  paused,
  holdAuto,
  onTogglePause,
  onAdvance,
  finishing,
}: {
  canAdvance: boolean;
  handsFree: boolean;
  paused: boolean;
  /** Freeze the auto-countdown (e.g. while the rephrasing is still playing).
   *  The button stays tappable — this only gates the automatic advance. */
  holdAuto: boolean;
  onTogglePause: () => void;
  onAdvance: () => void;
  finishing: boolean;
}) {
  const fill = useRef(new Animated.Value(0)).current;
  const [hereWeGo, setHereWeGo] = useState(false);
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;

  useEffect(() => {
    if (!canAdvance || !handsFree || paused || holdAuto) {
      fill.stopAnimation();
      return;
    }
    setHereWeGo(false);
    // Advance the fill from wherever it is (0 on first run, or where it was
    // paused). Small ramp then a slower crawl gives it presence.
    fill.stopAnimation((value) => {
      Animated.timing(fill, {
        toValue: 1,
        duration: AUTO_ADVANCE_MS * (1 - value),
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) advanceRef.current();
      });
    });
    // Flip the label to "Here we go" near the end.
    const flipAt = AUTO_ADVANCE_MS * 0.82;
    const flipTimer = setTimeout(() => setHereWeGo(true), flipAt);
    return () => clearTimeout(flipTimer);
  }, [canAdvance, handsFree, paused, holdAuto, fill]);

  const label = finishing
    ? handsFree && hereWeGo
      ? 'Wrapping up'
      : 'Finish session'
    : handsFree && hereWeGo
      ? 'Here we go'
      : 'Next cue';

  return (
    <View style={styles.advanceBar}>
      {handsFree ? (
        <Pressable
          onPress={onTogglePause}
          accessibilityRole="button"
          accessibilityLabel={paused ? 'Resume auto-advance' : 'Pause auto-advance'}
          hitSlop={8}
          style={styles.pauseBtn}
        >
          <Icon name={paused ? 'play' : 'pause'} size={20} color={colors.text} />
        </Pressable>
      ) : null}
      <Pressable
        onPress={onAdvance}
        disabled={!canAdvance}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.advancePill, !canAdvance && styles.advancePillDisabled]}
      >
        {handsFree ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.advanceFill,
              {
                width: fill.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }),
              },
            ]}
          />
        ) : null}
        <AppText variant="heading" color={colors.onAccent} style={styles.advanceLabel}>
          {label}
        </AppText>
      </Pressable>
    </View>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.notice}>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.noticeBody}>
        {body}
      </AppText>
    </View>
  );
}

// Fixed ink for the hero (matches 5b's dark card on paper).
const HERO_INK = '#171512';
const HERO_LIME = '#C8F04A';

const makeStyles = () =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    setLabel: { letterSpacing: 1.2, fontFamily: fonts.mono },

    loadingCard: {
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      ...stickerShadow(colors.borderStrong),
      borderRadius: radius.card,
      padding: spacing.xl,
      marginTop: spacing.md,
      alignItems: 'center',
      gap: spacing.md,
    },
    loadingMsg: { marginTop: spacing.xs },

    // Ink hero — reflex number, PB pill, decorative corner lime blob.
    hero: {
      marginTop: spacing.md,
      backgroundColor: HERO_INK,
      borderRadius: 28,
      padding: spacing.lg,
      overflow: 'hidden',
      position: 'relative',
    },
    heroBlob: {
      position: 'absolute',
      top: -40,
      right: -30,
      width: 150,
      height: 150,
      borderRadius: 999,
      backgroundColor: 'rgba(200,240,74,0.14)',
    },
    heroInner: { position: 'relative' },
    pbPill: {
      alignSelf: 'flex-start',
      backgroundColor: HERO_LIME,
      borderRadius: radius.pill,
      paddingHorizontal: 10,
      paddingVertical: 5,
    },
    pbText: { fontFamily: fonts.extrabold, letterSpacing: 1.2, fontSize: 11 },
    pbLabel: { letterSpacing: 1.2 },
    heroNum: {
      color: HERO_LIME,
      fontSize: 78,
      lineHeight: 82,
      letterSpacing: -4.5,
      fontFamily: fonts.black,
      marginTop: spacing.sm + 4,
      includeFontPadding: false,
    },
    heroSub: { fontSize: 17, lineHeight: 25, marginTop: spacing.sm },
    heroStrike: {
      color: 'rgba(253,251,244,0.5)',
      textDecorationLine: 'line-through',
    },

    // WHAT YOU SAID — sticker card.
    saidCard: {
      marginTop: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      borderRadius: 22,
      paddingVertical: spacing.md - 2,
      paddingHorizontal: spacing.md,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    saidTop: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    saidLabel: { letterSpacing: 1.4, fontFamily: fonts.extrabold, fontSize: 10.5 },
    playRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 4,
    },
    playDur: { fontFamily: fonts.bold, fontSize: 12.5 },
    transcript: {
      fontSize: 17,
      lineHeight: 25,
      color: colors.text,
      marginTop: spacing.sm,
    },
    hit: {
      backgroundColor: PEACH,
      // Fixed ink, not colors.text: the peach is a fixed light tint, so a themed
      // (cream in dark mode) label would vanish on it.
      color: '#171512',
      fontFamily: fonts.bold,
    },
    correctionPill: {
      backgroundColor: colors.lime,
      borderRadius: 14,
      paddingVertical: 9,
      paddingHorizontal: 12,
      marginTop: spacing.sm + 2,
    },
    correctionText: { fontSize: 15.5, fontFamily: fonts.bold },
    correctionInline: { marginTop: spacing.sm, fontSize: 17, lineHeight: 25, fontFamily: fonts.semibold },

    // Bottom advance bar.
    footerSpacer: { flex: 1 },
    advanceBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: spacing.sm,
    },
    pauseBtn: {
      width: 58,
      height: 58,
      borderRadius: 999,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      flex: 0,
    },
    advancePill: {
      flex: 1,
      minHeight: 58,
      backgroundColor: colors.accent,
      borderRadius: 999,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    advancePillDisabled: { opacity: 0.4 },
    advanceFill: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      backgroundColor: 'rgba(200,240,74,0.26)',
    },
    advanceLabel: { fontSize: 17 },

    // Fallback notices (loading/error/no-speech).
    notice: {
      marginTop: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      borderRadius: radius.lg,
      padding: spacing.lg,
      gap: spacing.sm,
      ...stickerShadow(colors.borderStrong),
    },
    noticeBody: { marginTop: spacing.xs },
    upgradeBtn: { marginTop: spacing.md },
  });

// Silence unused type import when this file is re-checked outside RN context.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _Lang = Language;
