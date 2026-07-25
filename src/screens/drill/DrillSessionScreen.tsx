import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { ActivityIndicator, Animated, Linking, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag, ProgressBar } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { SILENCE_DBFS } from '../../audio/config';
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
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'DrillSession'>;

function formatTime(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `0:${s.toString().padStart(2, '0')}`;
}

// Map dBFS metering (~-60..0) to a 0..1 level for the meter bar.
function meterLevel(metering: number | undefined): number {
  if (typeof metering !== 'number') return 0;
  const floor = -60;
  return Math.max(0, Math.min(1, (metering - floor) / -floor));
}

// Feature 1 — recovery phrases the Stuck Helper offers when a user freezes.
// One is picked at random per rep so it varies over time.
const STUCK_PHRASES = [
  "Try starting with: 'What I mean is…'",
  "Try: 'The thing is…'",
  "Try: 'To be honest…'",
  "Try: 'What I'm trying to say is…'",
];

let styles: ReturnType<typeof makeStyles>;

export function DrillSessionScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { mode, sessionLength, promptIndex = 0, coachCategory, ritual, customPrompts, sessionSeed = 0 } =
    route.params;
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const dailyPrompts = useAppStore((s) => s.byLang[s.activeLanguage].dailyPrompts);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const handsFreeModeEnabled = useAppStore((s) => s.handsFreeModeEnabled);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  // --- EXPERIMENTAL (Phase 2b): pre-speech word-pairing hint. Deliberately
  // isolated — remove this selector + the <hint> block below to revert, nothing
  // else depends on it. A pre-speech hint may itself trigger the freeze it aims
  // to prevent, so it's kept trivially removable. ---
  const showPairingHint = useAppStore((s) =>
    s.phrasings.some((p) => p.issueType === 'wrong_collocation')
  );

  // Prompt source priority: explicit custom list (rehearse / evening review) >
  // coaching category > today's generated morning prompts (ritual) > seed pool.
  const ritualPrompts =
    ritual && dailyPrompts && dailyPrompts.date === new Date().toISOString().slice(0, 10)
      ? dailyPrompts.prompts
      : null;
  const customList = customPrompts && customPrompts.length > 0 ? customPrompts : null;

  const total = customList ? customList.length : PROMPTS_PER_SESSION[sessionLength];
  const promptText = customList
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

  // Reset the per-session score/reflex buffer at the start of a session.
  useEffect(() => {
    if (promptIndex === 0) {
      useAppStore.getState().startSession();
      logEvent('session_started', { mode, sessionLength, ritual: !!ritual, total });
    }
  }, [promptIndex]);

  const onComplete = useCallback(
    (uri: string | null, meta: RepMeta) => {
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
    [navigation, mode, sessionLength, promptIndex, total, promptText, promptCategory, coachCategory, ritual, customPrompts, sessionSeed]
  );

  // Feature 2 — hands-free: read the prompt aloud, then start the countdown.
  // Resolves on TTS done (with a safety timeout) so the rep never hangs.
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
          // Premium voice (ElevenLabs, cached) when available; device TTS otherwise.
          speak(promptText, { language: activeLanguage, onDone: finish });
        } catch {
          finish();
        }
        // Safety net: continue even if no TTS callback fires (or TTS is absent).
        setTimeout(finish, 9000);
      }),
    [promptText, activeLanguage]
  );

  const { phase, countdownValue, elapsedMs, metering, stuck, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds,
    onComplete,
    prelude: handsFreeModeEnabled ? prelude : undefined,
  });

  // Feature 1 — pick one recovery phrase per rep (varies across reps).
  const stuckPhrase = useMemo(
    () => STUCK_PHRASES[Math.floor(Math.random() * STUCK_PHRASES.length)],
    [promptIndex]
  );

  // Read the prompt aloud during the countdown (if enabled). Stop the moment
  // recording starts so it never talks over the user, and on unmount. In
  // hands-free mode the prelude already read it, so we skip the countdown read.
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

  // --- Mic permission denied (Section 14 error state) -------------------
  if (phase === 'denied') {
    return (
      <Screen center>
        <View style={styles.deniedBody}>
          <AppText variant="display" center>
            🎙️
          </AppText>
          <AppText variant="title" center>
            Microphone access is off
          </AppText>
          <AppText variant="body" color={colors.textMuted} center>
            This whole app is about speaking out loud. Enable the microphone in
            Settings to start drilling.
          </AppText>
        </View>
        <View style={styles.deniedFooter}>
          <Button label="Open Settings" onPress={() => Linking.openSettings()} />
          <Button
            label="Go back"
            variant="ghost"
            onPress={() => navigation.goBack()}
          />
        </View>
      </Screen>
    );
  }

  const isRecording = phase === 'recording';
  const progress = Math.min(1, elapsedMs / (maxRecordingSeconds * 1000));

  return (
    <Screen>
      <Tag label={`CUE ${promptIndex + 1} OF ${total}`} />

      {/* Transparent coaching framing (Phase 3.2) */}
      {coachCategory ? (
        <View style={styles.coachBanner}>
          <AppText variant="caption" color={colors.text}>
            🎯 Themed around {CATEGORY_LABELS[coachCategory].toLowerCase()} — your trickiest
            category lately.
          </AppText>
        </View>
      ) : null}

      <View style={styles.promptArea}>
        <AppText variant="title" center>
          {promptText}
        </AppText>
        {/* EXPERIMENTAL (Phase 2b) — word-pairing hint; remove to revert. */}
        {showPairingHint ? (
          <AppText variant="caption" color={colors.textFaint} center style={styles.pairingHint}>
            Watch your word pairings on this one.
          </AppText>
        ) : null}
      </View>

      {phase === 'requesting' ? (
        // Cue is already visible above while the mic prepares — so read-aloud
        // never fires before the cue is on screen.
        <View style={styles.stage}>
          <ActivityIndicator color={colors.accent} />
          <AppText variant="caption" color={colors.textFaint} center style={styles.preparing}>
            Getting the mic ready…
          </AppText>
        </View>
      ) : phase === 'countdown' ? (
        <View style={styles.stage}>
          <View style={styles.ring}>
            <AppText variant="display" color={colors.text} mono>
              {countdownValue}
            </AppText>
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            Get ready — start speaking when the mic goes live.
          </AppText>
        </View>
      ) : (
        <View style={styles.stage}>
          <View style={styles.recRow}>
            <View style={styles.recDot} />
            <AppText variant="heading" color={colors.record}>
              Recording
            </AppText>
            <AppText variant="heading" color={colors.textMuted} mono>
              {formatTime(elapsedMs)}
            </AppText>
          </View>

          {/* Live input level from metering */}
          <View style={styles.meterTrack}>
            <View
              style={[
                styles.meterFill,
                {
                  width: `${meterLevel(metering) * 100}%`,
                  backgroundColor:
                    (metering ?? -160) > SILENCE_DBFS
                      ? colors.text
                      : colors.textFaint,
                },
              ]}
            />
          </View>

          {/* Progress toward the hard cap */}
          <ProgressBar progress={progress} height={4} style={styles.progressBar} />
          <AppText variant="caption" color={colors.textFaint} center>
            {`Auto-stops on silence · max ${maxRecordingSeconds}s`}
          </AppText>
        </View>
      )}

      {/* Feature 1 — Stuck Helper: a gentle whisper, never a modal. It overlays
          without blocking the mic or the Done button (pointerEvents none). */}
      <StuckHint visible={stuck} phrase={stuckPhrase} />

      <View style={styles.footer}>
        <Button
          label={isRecording ? 'Done speaking' : 'Get ready…'}
          variant={isRecording ? 'primary' : 'secondary'}
          onPress={stop}
          disabled={!isRecording}
        />
      </View>
    </Screen>
  );
}

// A subtle recovery-phrase card that slides up from the bottom while the user
// is frozen, and fades away the instant speech resumes. Purely visual.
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
          transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) },
          ],
        },
      ]}
    >
      <AppText variant="caption" color={colors.textFaint} style={styles.hintLabel}>
        FEELING STUCK? JUST START TALKING
      </AppText>
      <AppText variant="label" color={colors.text}>
        {phrase}
      </AppText>
    </Animated.View>
  );
}

const makeStyles = () => StyleSheet.create({
  coachBanner: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.card,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  promptArea: {
    flex: 1,
    justifyContent: 'center',
  },
  pairingHint: {
    marginTop: spacing.sm,
  },
  stage: {
    gap: spacing.md,
    alignItems: 'center',
  },
  ring: {
    width: 140,
    height: 140,
    borderRadius: radius.pill,
    borderWidth: 3,
    borderColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  recDot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.record,
  },
  meterTrack: {
    alignSelf: 'stretch',
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  meterFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  progressBar: {
    alignSelf: 'stretch',
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  hintCard: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: 96,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 2,
    ...shadows.md,
  },
  hintLabel: {
    letterSpacing: 0.5,
  },
  preparing: {
    marginTop: spacing.md,
  },
  deniedBody: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  deniedFooter: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
});
