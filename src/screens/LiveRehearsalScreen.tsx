import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { Screen, AppText, Icon, WaveBars } from '../components';
import { colors, fonts, radius, spacing, useThemedStyles } from '../theme';
import { getLivePersona, hasHeroPersona } from '../constants/livePersonas';
import { naturalnessLabel } from '../lib/metrics';
import { assessSkill } from '../lib/difficulty';
import { speak as speakAloud, stopSpeech } from '../services/speech';
import { logEvent } from '../services/analytics';
import { haptics } from '../lib/haptics';
import { SILENCE_DBFS, STUCK_HINT_MS, MONITOR_INTERVAL_MS } from '../audio/config';
import { useAppStore } from '../store/useAppStore';
import {
  openingLine,
  converseTurn,
  debriefConversation,
  type ConvTurn,
  type Debrief,
  type Difficulty,
} from '../services/rehearsal';
import { fetchResponseHint } from '../services/responseHint';
import { resolveSessionLength } from '../config/features';
import { PROMPTS_PER_SESSION } from '../constants/prompts';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveRehearsal'>;

// Live rehearsal: brief (pick how hard) → a phone-call-style live stage (one
// hero turn at a time) → done. Runs on the same converse/debrief backend the
// text-based Rehearsal screen uses (no live agent worker exists yet), so "how
// hard" is real: it's sent straight to the AI partner's prompt. Turn count
// follows the app-wide session length (Home's Quick/Standard/Custom picker —
// 3/5/8/12/20), same as Speed Round, so a "marathon" rehearsal really is one.
const DIFFICULTIES: Difficulty[] = ['Easy', 'Realistic', 'Tough'];
// Rough per-turn pace (think + speak) for the Brief screen's "~N MIN" estimate.
const SEC_PER_TURN = 45;

// The live stage is a phone-call focus surface — dark in both app themes,
// same convention as the drill instrument.
const STAGE_BG = '#1d1b20';
const CREAM = '#FDFBF4';
const LIME = '#C8F04A';
const INK = '#171512';

// Recorder needs metering for the silence-detection hint below.
const RECORD_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

// Last-resort fallback if the cue-specific hint fetch hasn't landed by the
// time the popup would show — generic, always safe to say.
const FALLBACK_HINTS = [
  "Let me think about that for a second.",
  "That's a fair question.",
  "Give me a moment to put this the right way.",
];

type Stage = 'brief' | 'live' | 'done';
type TurnPhase = 'idle' | 'recording' | 'thinking';

const mmss = (sec: number): string => {
  const m = Math.floor(sec / 60);
  const s = Math.max(0, Math.floor(sec % 60));
  return `${m}:${s.toString().padStart(2, '0')}`;
};

// A compact "SALARY REVIEW"-style label from the free-typed scenario, for the
// Done screen's meta line (matches the design; the raw sentence is too long).
const shortLabel = (s: string): string =>
  s.trim().split(/\s+/).filter(Boolean).slice(0, 2).join(' ').toUpperCase();

let styles: ReturnType<typeof makeStyles>;

export function LiveRehearsalScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { scenario } = route.params;
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const preferredDrillLength = useAppStore((s) => s.preferredDrillLength);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const persona = getLivePersona(scenario);
  const speakerLabel = (hasHeroPersona(scenario) ? persona.role : persona.name).toUpperCase();

  // Same session-length source as Home/Speed Round — Quick/Standard are free,
  // Custom (long/deep/marathon) needs Pro, downgraded defensively otherwise.
  const maxTurns = PROMPTS_PER_SESSION[resolveSessionLength(preferredDrillLength, isSubscribed)];
  const estMin = Math.max(1, Math.round((maxTurns * SEC_PER_TURN) / 60));

  const recorder = useAudioRecorder(RECORD_OPTIONS);
  const recorderState = useAudioRecorderState(recorder);

  const [stage, setStage] = useState<Stage>('brief');
  // Adaptive default (Phase 5): start on the tier the user's recent reps earn —
  // still fully overridable via the HOW HARD pills below.
  const [difficulty, setDifficulty] = useState<Difficulty>(
    () => assessSkill(useAppStore.getState().byLang[useAppStore.getState().activeLanguage]).rehearsal
  );
  const [micDenied, setMicDenied] = useState(false);
  const [turnPhase, setTurnPhase] = useState<TurnPhase>('thinking');
  const [turnIndex, setTurnIndex] = useState(0);
  const [partnerLine, setPartnerLine] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [debrief, setDebrief] = useState<Debrief | null>(null);
  const [debriefLoading, setDebriefLoading] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [hintPhrase, setHintPhrase] = useState('');

  const historyRef = useRef<ConvTurn[]>([]);
  const userLinesRef = useRef<string[]>([]);
  const callStartRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const stoppingRef = useRef(false);
  const activeRef = useRef(true);
  const meteringRef = useRef(SILENCE_DBFS - 20);
  const lastLoudRef = useRef(0);
  const stuckRef = useRef(false);
  const debriefStartedRef = useRef(false);
  useEffect(() => () => {
    activeRef.current = false;
    stopSpeech();
  }, []);

  // Mic button breathing glow (always) + expanding rings (while recording) —
  // matches the design's `breathe`/`ring` keyframes.
  const breathe = useRef(new Animated.Value(0)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (stage !== 'live') return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1400, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1400, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [stage, breathe]);
  useEffect(() => {
    if (turnPhase !== 'recording') return;
    const ringLoop = (v: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(v, { toValue: 1, duration: 1600, useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );
    const l1 = ringLoop(ring1, 0);
    const l2 = ringLoop(ring2, 800);
    l1.start();
    l2.start();
    return () => {
      l1.stop();
      l2.stop();
      ring1.setValue(0);
      ring2.setValue(0);
    };
  }, [turnPhase, ring1, ring2]);

  const speak = (text: string) => {
    if (!ttsEnabled || !text) return;
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    stopSpeech();
    void speakAloud(text, { language: activeLanguage });
  };

  // Recording clock — free-running while recording (no cap; a full sentence
  // can take longer than a curveball's snap answer).
  useEffect(() => {
    if (turnPhase !== 'recording') return;
    const id = setInterval(() => {
      elapsedRef.current += 1;
      if (activeRef.current) setElapsedSec(elapsedRef.current);
    }, 1000);
    return () => clearInterval(id);
  }, [turnPhase]);

  useEffect(() => {
    if (typeof recorderState.metering === 'number') meteringRef.current = recorderState.metering;
  }, [recorderState.metering]);

  // Fetch a recovery line for whatever the partner JUST SAID, the moment their
  // line lands — i.e. while the user is still reading it and reaching for the
  // mic. Waiting for silence mid-recording left far too little time: the popup
  // fires 3s in, and a cold function call can take longer than that on its own.
  useEffect(() => {
    if (stage !== 'live' || !partnerLine) return;
    let cancelled = false;
    // A safe generic line immediately, swapped for the tailored one on arrival.
    setHintPhrase(FALLBACK_HINTS[Math.floor(Math.random() * FALLBACK_HINTS.length)]);
    fetchResponseHint(partnerLine, scenario).then((h) => {
      if (!cancelled && activeRef.current) setHintPhrase(h.starter);
    });
    return () => {
      cancelled = true;
    };
  }, [stage, partnerLine, scenario]);

  // Same silence-triggered popup as the drill's Stuck Helper — shows the line
  // prefetched above. Replaces the old manual "Need a line?" tap.
  useEffect(() => {
    if (turnPhase !== 'recording') {
      stuckRef.current = false;
      setStuck(false);
      return;
    }
    lastLoudRef.current = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      if (meteringRef.current > SILENCE_DBFS) {
        lastLoudRef.current = now;
        if (stuckRef.current) {
          stuckRef.current = false;
          setStuck(false);
        }
        return;
      }
      if (now - lastLoudRef.current > STUCK_HINT_MS && !stuckRef.current) {
        stuckRef.current = true;
        setStuck(true);
      }
    }, MONITOR_INTERVAL_MS);
    return () => clearInterval(id);
  }, [turnPhase]);

  useEffect(() => {
    return () => {
      if (!stoppingRef.current) recorder.stop().catch(() => {});
    };
  }, [recorder]);

  const startTalking = async () => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!activeRef.current) return;
    if (!granted) {
      setMicDenied(true);
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    try {
      await recorder.prepareToRecordAsync();
    } catch {
      // proceed — record() will surface any real failure
    }
    logEvent('rehearsal_started', { scenario, mode: 'live', difficulty });
    callStartRef.current = Date.now();
    setStage('live');
    setTurnPhase('thinking');
    const line = await openingLine(scenario, difficulty);
    if (!activeRef.current) return;
    historyRef.current.push({ role: 'partner', text: line });
    setPartnerLine(line);
    speak(line);
    setTurnPhase('idle');
  };

  // Speaking the partner's line (and the opening line) flips the audio session
  // to allowsRecording:false — re-arm it every turn or record() silently no-ops.
  const startRecording = async () => {
    if (turnPhase !== 'idle') return;
    elapsedRef.current = 0;
    setElapsedSec(0);
    stopSpeech();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    try {
      await recorder.prepareToRecordAsync();
    } catch {
      // proceed — record() will surface any real failure
    }
    try {
      recorder.record();
      setTurnPhase('recording');
      haptics.medium();
    } catch {
      // mic failed to start — stay idle, let them try again
    }
  };

  // Whole-conversation naturalness analysis — kicked off the moment the call
  // ends (see finishCall), not on the "See feedback" tap, so it's usually
  // already done by the time the user has looked at their turn list.
  const runDebrief = async () => {
    if (debriefStartedRef.current) return;
    debriefStartedRef.current = true;
    setDebriefLoading(true);
    const d = await debriefConversation(scenario, userLinesRef.current);
    if (!activeRef.current) return;
    setDebrief(d);
    setDebriefLoading(false);
    if (d.moments.length > 0) useAppStore.getState().recordRepPhrasings(d.moments);
    logEvent('rehearsal_completed', {
      scenario,
      mode: 'live',
      difficulty,
      naturalness: d.naturalness_rating,
      phrasings: d.moments.length,
    });
  };

  const finishCall = () => {
    const totalSec = callStartRef.current ? Math.round((Date.now() - callStartRef.current) / 1000) : 0;
    if (activeRef.current) {
      setElapsedSec(totalSec);
      setStage('done');
      void runDebrief();
    }
  };

  const stopAndSend = async () => {
    if (turnPhase !== 'recording' || stoppingRef.current) return;
    stoppingRef.current = true;
    haptics.light();
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri ?? null;
    } catch {
      uri = recorder.uri ?? null;
    }
    stoppingRef.current = false;
    if (!activeRef.current) return;
    setTurnPhase('thinking');

    if (!uri) {
      setTurnPhase('idle');
      return;
    }

    const result = await converseTurn({ scenario, history: historyRef.current, audioUri: uri, difficulty });
    if (!activeRef.current) return;

    if (!result.user_transcript) {
      // Nothing usable was heard — replay the retry prompt and let them answer
      // the SAME turn again instead of silently burning one of five turns.
      if (result.reply) {
        historyRef.current.push({ role: 'partner', text: result.reply });
        setPartnerLine(result.reply);
        speak(result.reply);
      }
      setTurnPhase('idle');
      return;
    }

    historyRef.current.push({ role: 'user', text: result.user_transcript });
    userLinesRef.current.push(result.user_transcript);
    if (result.reply) {
      historyRef.current.push({ role: 'partner', text: result.reply });
      setPartnerLine(result.reply);
      speak(result.reply);
    }

    const nextTurn = turnIndex + 1;
    setTurnIndex(nextTurn);
    if (result.done || nextTurn >= maxTurns) {
      finishCall();
    } else {
      setTurnPhase('idle');
    }
  };

  const endCall = async () => {
    if (turnPhase === 'recording' && !stoppingRef.current) {
      stoppingRef.current = true;
      try {
        await recorder.stop();
      } catch {
        // discard — no scoring for an abandoned reply
      }
      stoppingRef.current = false;
    }
    stopSpeech();
    finishCall();
  };

  const seeFeedback = () => {
    setFeedbackOpen(true);
    void runDebrief(); // no-op if finishCall already started it
  };

  const runItAgain = () => {
    historyRef.current = [];
    userLinesRef.current = [];
    callStartRef.current = null;
    debriefStartedRef.current = false;
    setTurnIndex(0);
    setPartnerLine('');
    setDebrief(null);
    setDebriefLoading(false);
    setFeedbackOpen(false);
    setStage('brief');
  };

  const exit = () => {
    activeRef.current = false;
    stopSpeech();
    navigation.goBack();
  };

  // --- Mic denied -----------------------------------------------------------
  if (micDenied) {
    return (
      <Screen center>
        <AppText variant="title" center>
          Microphone is off
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.deniedSub}>
          Enable the mic in Settings to rehearse this out loud.
        </AppText>
        <Pressable onPress={exit} style={styles.mainLink} accessibilityRole="button" accessibilityLabel="Go back">
          <AppText variant="label" color={colors.textMuted}>
            Go back
          </AppText>
        </Pressable>
      </Screen>
    );
  }

  // --- Brief (10a) ------------------------------------------------------------
  if (stage === 'brief') {
    return (
      <Screen>
        <Pressable onPress={exit} style={styles.mainLink} accessibilityRole="button" accessibilityLabel="Back to Practice">
          <Icon name="chevron-left" size={18} color={colors.textMuted} />
          <AppText variant="label" color={colors.textMuted}>
            Practice
          </AppText>
        </Pressable>

        <AppText variant="overline" color={colors.textMuted} style={styles.briefMeta}>
          REHEARSAL · {maxTurns} TURNS · ~{estMin} MIN
        </AppText>
        <AppText style={styles.briefHeadline}>{scenario}</AppText>

        <View style={styles.briefRows}>
          <View style={styles.briefRow}>
            <AppText variant="overline" color={colors.textMuted} style={styles.briefRowLabel}>
              THEY PLAY
            </AppText>
            <AppText variant="heading" style={styles.briefRowValue}>
              {persona.role}
            </AppText>
            <Icon name="chevron-right" size={16} color={colors.textFaint} />
          </View>
          <View style={styles.briefRow}>
            <AppText variant="overline" color={colors.textMuted} style={styles.briefRowLabel}>
              YOU WANT
            </AppText>
            <AppText variant="heading" style={styles.briefRowValue}>
              {persona.goal}
            </AppText>
            <Icon name="chevron-right" size={16} color={colors.textFaint} />
          </View>
        </View>

        <AppText variant="overline" color={colors.textMuted} style={styles.howHardLabel}>
          HOW HARD
        </AppText>
        <View style={styles.moodTrack}>
          {DIFFICULTIES.map((d) => (
            <Pressable
              key={d}
              onPress={() => setDifficulty(d)}
              style={[styles.moodPill, difficulty === d && styles.moodPillActive]}
              accessibilityRole="button"
              accessibilityLabel={d}
              accessibilityState={{ selected: difficulty === d }}
            >
              <AppText variant="label" color={difficulty === d ? colors.onAccent : colors.textMuted}>
                {d}
              </AppText>
            </Pressable>
          ))}
        </View>

        <View style={styles.briefSpacer} />

        <Pressable onPress={startTalking} style={styles.startBtn} accessibilityRole="button" accessibilityLabel="Start talking">
          <Icon name="mic" size={17} color={colors.lime} />
          <AppText variant="heading" color={colors.onAccent}>
            Start talking
          </AppText>
        </Pressable>
      </Screen>
    );
  }

  // --- Live stage (10b / 10c) ------------------------------------------------
  if (stage === 'live') {
    const recording = turnPhase === 'recording';
    const thinking = turnPhase === 'thinking';
    const hint = thinking ? 'One sec…' : recording ? "Tap when you're done" : 'Tap to answer';

    return (
      <SafeAreaView style={styles.stageRoot} edges={['top', 'bottom']}>
        <View style={styles.stageGlow} pointerEvents="none" />
        <View style={styles.stageInner}>
          <View style={styles.stageHeader}>
            <Pressable onPress={endCall} accessibilityRole="button" accessibilityLabel="End call">
              <Icon name="x" size={20} color="rgba(253,251,244,0.6)" />
            </Pressable>
            <AppText variant="label" mono color="rgba(253,251,244,0.72)">
              {turnIndex + 1} / {maxTurns}
            </AppText>
          </View>

          <View style={styles.stageProgressRow}>
            {Array.from({ length: maxTurns }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.stageSeg,
                  i < turnIndex && styles.stageSegDone,
                  i === turnIndex && styles.stageSegCurrent,
                ]}
              />
            ))}
          </View>

          <View style={styles.speakerRow}>
            <View style={styles.speakerDot} />
            <AppText variant="label" mono color="rgba(253,251,244,0.6)" style={styles.speakerLabelText}>
              {speakerLabel}
            </AppText>
          </View>

          {recording ? (
            <>
              <AppText style={styles.partnerLineSmall}>{partnerLine}</AppText>
              <AppText variant="overline" color={LIME} style={styles.youLabel}>
                YOU
              </AppText>
              <View style={styles.waveArea}>
                <WaveBars color={LIME} height={56} barWidth={3.5} gap={3} count={18} />
              </View>
            </>
          ) : (
            <AppText style={styles.partnerLineBig}>{partnerLine}</AppText>
          )}

          <View style={styles.stageSpacer} />

          <View style={styles.micCluster}>
            <AppText style={styles.stageClock}>{recording ? mmss(elapsedSec) : ''}</AppText>
            <Pressable
              onPress={recording ? stopAndSend : startRecording}
              disabled={thinking}
              accessibilityRole="button"
              accessibilityLabel={recording ? "Tap when you're done" : 'Tap to answer'}
              style={styles.micTapArea}
            >
              <Animated.View
                style={[
                  styles.micGlow,
                  {
                    transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) }],
                    opacity: breathe.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }),
                  },
                ]}
              />
              {recording ? (
                <>
                  <Animated.View
                    style={[
                      styles.micRing,
                      {
                        transform: [{ scale: ring1.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
                        opacity: ring1.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                      },
                    ]}
                  />
                  <Animated.View
                    style={[
                      styles.micRing,
                      {
                        transform: [{ scale: ring2.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
                        opacity: ring2.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                      },
                    ]}
                  />
                </>
              ) : null}
              <View style={styles.micButton}>
                {thinking ? (
                  <ActivityIndicator color={INK} />
                ) : recording ? (
                  <View style={styles.micStopIcon} />
                ) : (
                  <Icon name="mic" size={30} color={INK} />
                )}
              </View>
            </Pressable>
            <AppText variant="label" color="rgba(253,251,244,0.7)">
              {hint}
            </AppText>
          </View>

          {/* Silence-triggered recovery hint — same idea as the drill's Stuck
              Helper, surfaced automatically instead of a manual "Need a line?"
              tap. Ending the call is the header X; nothing else needed here. */}
          <StuckHint visible={stuck && recording} phrase={hintPhrase} />
        </View>
      </SafeAreaView>
    );
  }

  // --- Done (10d) — same "Ledger" language as the Speed Round Summary -------
  if (stage === 'done') {
    const headline =
      turnIndex >= maxTurns
        ? `${maxTurns} turns,\nall answered.`
        : turnIndex === 0
          ? 'Call ended.'
          : `${turnIndex} of ${maxTurns} turns\nanswered.`;

    return (
      <Screen scroll>
        <View style={styles.header}>
          <AppText style={styles.headerMeta}>
            {shortLabel(scenario)} · {mmss(elapsedSec)}
          </AppText>
          <Pressable onPress={exit} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}>
            <Icon name="x" size={18} color={colors.textMuted} />
          </Pressable>
        </View>

        <View style={styles.completeRow}>
          <View style={styles.completeDot} />
          <AppText style={styles.completeLabel}>REHEARSAL COMPLETE</AppText>
        </View>
        <AppText style={styles.headline}>{headline}</AppText>

        {feedbackOpen ? (
          debriefLoading || !debrief ? (
            <View style={styles.debriefLoading}>
              <ActivityIndicator color={colors.accent} />
              <AppText variant="body" color={colors.textMuted}>
                Building your feedback…
              </AppText>
            </View>
          ) : (
            <DebriefView debrief={debrief} />
          )
        ) : (
          <>
            <AppText style={styles.sectionLabel}>THE TURNS</AppText>
            <View>
              {userLinesRef.current.map((line, i) => (
                <View
                  key={i}
                  style={[styles.repRow, i === userLinesRef.current.length - 1 && styles.repRowLast]}
                >
                  <AppText style={styles.repNum}>{i + 1}</AppText>
                  <AppText style={styles.repText} numberOfLines={2}>
                    {line}
                  </AppText>
                  <Icon name="check" size={15} color={colors.text} />
                </View>
              ))}
            </View>
          </>
        )}

        <View style={styles.footer}>
          {feedbackOpen ? (
            <Pressable onPress={exit} accessibilityRole="button" accessibilityLabel="Done" style={styles.done}>
              <AppText variant="heading" color={colors.onAccent} style={styles.doneLabel}>
                Done
              </AppText>
            </Pressable>
          ) : (
            <Pressable
              onPress={seeFeedback}
              style={styles.feedbackBtn}
              accessibilityRole="button"
              accessibilityLabel="See feedback"
            >
              <AppText variant="heading" color={colors.onLime}>
                See feedback
              </AppText>
              <Icon name="arrow-right" size={17} color={colors.onLime} />
            </Pressable>
          )}
          <Pressable onPress={runItAgain} accessibilityRole="button" accessibilityLabel="Run it again" style={styles.runAnother}>
            <AppText variant="label" color={colors.textMuted}>
              Run it again
            </AppText>
          </Pressable>
        </View>
      </Screen>
    );
  }

  return null;
}

// A subtle recovery-line card that slides up while the user is stuck in
// silence — mirrors the drill's Stuck Helper, styled for the dark stage.
function StuckHint({ visible, phrase }: { visible: boolean; phrase: string }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: visible ? 1 : 0,
      duration: visible ? 260 : 140,
      useNativeDriver: true,
    }).start();
  }, [visible, anim]);

  if (!phrase) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.hintCard,
        {
          opacity: anim,
          transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
      <AppText variant="caption" color={LIME} style={styles.hintLabel}>
        NEED A LINE? TRY THIS
      </AppText>
      <AppText variant="label" color={CREAM}>
        {phrase}
      </AppText>
    </Animated.View>
  );
}

function DebriefView({ debrief }: { debrief: Debrief }) {
  const nat = naturalnessLabel(debrief.naturalness_rating);
  return (
    <>
      <View style={styles.natBlock}>
        <AppText style={styles.sectionLabel}>HOW IT SOUNDED</AppText>
        <View style={styles.natRow}>
          <View style={[styles.natDot, nat.tone !== 'success' && styles.natDotAttn]} />
          <AppText style={styles.natValue}>{nat.label}</AppText>
        </View>
        {debrief.summary ? <AppText style={styles.debriefSummary}>{debrief.summary}</AppText> : null}
      </View>

      {debrief.moments.length > 0 ? (
        <>
          <AppText style={styles.sectionLabel}>MOMENTS TO POLISH</AppText>
          <View>
            {debrief.moments.map((m, i) => (
              <View
                key={i}
                style={[styles.momentRow, i === debrief.moments.length - 1 && styles.momentRowLast]}
              >
                <AppText style={styles.momentText}>
                  <Text style={styles.momentSaid}>"{m.said}"</Text>
                  {'  →  '}
                  <Text style={styles.momentBetter}>"{m.better}"</Text>
                </AppText>
              </View>
            ))}
          </View>
          <AppText variant="caption" color={colors.textMuted} style={styles.savedNote}>
            Saved to your phrasebook — review them in Progress.
          </AppText>
        </>
      ) : null}

      {debrief.encouragement ? (
        <View style={styles.carry}>
          <AppText style={styles.sectionLabel}>ENCOURAGEMENT</AppText>
          <AppText style={styles.carryText}>{debrief.encouragement}</AppText>
        </View>
      ) : null}
    </>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    mainLink: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
    deniedSub: { marginTop: spacing.sm, maxWidth: 300 },

    // Brief (10a)
    briefMeta: { marginTop: spacing.xl, letterSpacing: 1.6 },
    briefHeadline: {
      fontFamily: fonts.extrabold,
      fontSize: 34,
      lineHeight: 39,
      letterSpacing: -1.3,
      color: colors.text,
      marginTop: spacing.xs + 2,
    },
    briefRows: { marginTop: spacing.xl, borderTopWidth: 1, borderTopColor: colors.border },
    briefRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md + 1,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    briefRowLabel: { width: 84, letterSpacing: 1.4 },
    briefRowValue: { flex: 1 },
    howHardLabel: { marginTop: spacing.lg + 4, letterSpacing: 1.4 },
    moodTrack: {
      flexDirection: 'row',
      gap: 4,
      marginTop: spacing.sm + 2,
      padding: 4,
      borderRadius: 14,
      backgroundColor: colors.surfaceAlt,
    },
    moodPill: {
      flex: 1,
      alignItems: 'center',
      paddingVertical: 11,
      borderRadius: 11,
    },
    moodPillActive: { backgroundColor: colors.accent },
    briefSpacer: { flex: 1, minHeight: spacing.lg },
    startBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: spacing.md + 1,
      marginBottom: spacing.sm,
    },

    // Live stage (10b / 10c) — fixed dark focus surface
    stageRoot: { flex: 1, backgroundColor: STAGE_BG, position: 'relative', overflow: 'hidden' },
    stageGlow: {
      position: 'absolute',
      left: '50%',
      bottom: -160,
      width: 520,
      height: 520,
      marginLeft: -260,
      borderRadius: 260,
      backgroundColor: 'rgba(200,240,74,0.08)',
    },
    stageInner: { flex: 1, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
    stageHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    stageProgressRow: { flexDirection: 'row', gap: 5, marginTop: spacing.md - 2 },
    stageSeg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(253,251,244,0.16)' },
    stageSegDone: { backgroundColor: CREAM },
    stageSegCurrent: { backgroundColor: LIME },
    speakerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: spacing.xl },
    speakerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: CREAM },
    speakerLabelText: { letterSpacing: 1.6 },
    partnerLineBig: {
      fontFamily: fonts.bold,
      fontSize: 28,
      lineHeight: 37,
      letterSpacing: -0.6,
      color: CREAM,
      marginTop: spacing.sm + 4,
    },
    partnerLineSmall: {
      fontSize: 18,
      lineHeight: 26,
      color: 'rgba(253,251,244,0.5)',
      marginTop: spacing.sm,
    },
    youLabel: { marginTop: spacing.lg, letterSpacing: 1.6 },
    waveArea: { alignItems: 'center', marginTop: spacing.sm + 2 },
    stageSpacer: { flex: 1 },
    micCluster: { alignItems: 'center', paddingBottom: spacing.sm },
    stageClock: {
      fontFamily: fonts.bold,
      fontSize: 13,
      letterSpacing: 1,
      height: 18,
      color: LIME,
    },
    micTapArea: {
      width: 200,
      height: 180,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micGlow: {
      position: 'absolute',
      width: 180,
      height: 180,
      borderRadius: 90,
      backgroundColor: 'rgba(200,240,74,0.16)',
    },
    micRing: {
      position: 'absolute',
      width: 96,
      height: 96,
      borderRadius: 48,
      borderWidth: 2,
      borderColor: LIME,
    },
    micButton: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: LIME,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micStopIcon: { width: 24, height: 24, borderRadius: 5, backgroundColor: INK },
    hintCard: {
      marginTop: spacing.sm,
      marginBottom: spacing.md,
      backgroundColor: 'rgba(253,251,244,0.08)',
      borderWidth: 1,
      borderColor: 'rgba(253,251,244,0.16)',
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm + 2,
      gap: 3,
    },
    hintLabel: { letterSpacing: 1.2 },

    // Done (10d) + feedback — the same "Ledger" language as the Speed Round
    // Summary screen: mono meta/labels, hairline rows, one extrabold headline.
    header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    headerMeta: { fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 1.6, color: colors.textMuted },

    completeRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: spacing.xl },
    completeDot: { width: 9, height: 9, borderRadius: radius.pill, backgroundColor: colors.lime },
    completeLabel: { fontFamily: fonts.monoMedium, fontSize: 11, letterSpacing: 1.6, color: colors.textMuted },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 38,
      lineHeight: 44,
      letterSpacing: -1.6,
      color: colors.text,
      marginTop: spacing.sm + 2,
    },

    sectionLabel: {
      fontFamily: fonts.monoMedium,
      fontSize: 10.5,
      letterSpacing: 1.4,
      color: colors.textMuted,
      marginTop: spacing.lg + 2,
      marginBottom: 10,
    },

    // Hairline rows — turn list and moment list share this rhythm.
    repRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    repRowLast: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    repNum: { width: 14, fontFamily: fonts.monoMedium, fontSize: 12, color: colors.textMuted },
    repText: { flex: 1, fontSize: 15.5, lineHeight: 20, fontFamily: fonts.medium, color: colors.text },

    footer: { marginTop: 'auto', paddingTop: spacing.md, gap: 10 },
    done: { backgroundColor: colors.accent, borderRadius: 14, paddingVertical: 17, alignItems: 'center' },
    doneLabel: { fontSize: 16.5 },
    runAnother: { alignItems: 'center', paddingVertical: 4 },
    feedbackBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 9,
      backgroundColor: colors.lime,
      borderRadius: 14,
      paddingVertical: 17,
    },

    // Feedback content (folded into 10d, not a separate screen).
    debriefLoading: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.sm },
    natBlock: {
      marginTop: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: spacing.md + 2,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    natRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 6 },
    natDot: { width: 9, height: 9, borderRadius: radius.pill, backgroundColor: colors.lime },
    natDotAttn: { backgroundColor: colors.coral },
    natValue: { fontFamily: fonts.extrabold, fontSize: 26, lineHeight: 31, letterSpacing: -0.8, color: colors.text },
    debriefSummary: {
      fontSize: 15,
      lineHeight: 21,
      fontFamily: fonts.medium,
      color: colors.textMuted,
      marginTop: spacing.sm,
    },
    momentRow: { paddingVertical: 11, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    momentRowLast: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    momentText: { fontSize: 15, lineHeight: 21, color: colors.text },
    momentSaid: { fontFamily: fonts.medium, color: colors.textMuted, textDecorationLine: 'line-through' },
    momentBetter: { fontFamily: fonts.bold, backgroundColor: colors.lime, color: colors.onLime },
    savedNote: { marginTop: spacing.sm },
    carry: { marginTop: spacing.lg },
    carryText: {
      fontSize: 19,
      lineHeight: 27,
      fontFamily: fonts.semibold,
      color: colors.text,
      marginTop: spacing.xs - 1,
    },
  });
