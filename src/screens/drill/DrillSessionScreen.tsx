import React, { useCallback, useEffect } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import * as Speech from 'expo-speech';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { SILENCE_DBFS } from '../../audio/config';
import {
  getPrompt,
  getPromptCategory,
  getCategoryPrompt,
  CATEGORY_LABELS,
  MAX_RECORDING_SECONDS,
  PROMPTS_PER_SESSION,
} from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { speechTag } from '../../constants/languages';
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

let styles: ReturnType<typeof makeStyles>;

export function DrillSessionScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { mode, sessionLength, promptIndex = 0, coachCategory, ritual, customPrompts } =
    route.params;
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const dailyPrompts = useAppStore((s) => s.byLang[s.activeLanguage].dailyPrompts);
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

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
      ? getCategoryPrompt(activeLanguage, mode, coachCategory, promptIndex)
      : ritualPrompts
        ? ritualPrompts[promptIndex % ritualPrompts.length]
        : getPrompt(activeLanguage, mode, promptIndex);
  const promptCategory: string = customList
    ? 'unknown'
    : coachCategory
      ? coachCategory
      : ritualPrompts
        ? 'unknown'
        : getPromptCategory(activeLanguage, mode, promptIndex);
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
        coachCategory,
        ritual,
        customPrompts,
      });
    },
    [navigation, mode, sessionLength, promptIndex, total, promptText, promptCategory, coachCategory, ritual, customPrompts]
  );

  const { phase, countdownValue, elapsedMs, metering, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds,
    onComplete,
  });

  // Read the prompt aloud during the countdown (if enabled). Stop the moment
  // recording starts so it never talks over the user, and on unmount.
  useEffect(() => {
    if (!ttsEnabled) return;
    if (phase === 'countdown') {
      Speech.stop();
      Speech.speak(promptText, { rate: 0.98, language: speechTag(activeLanguage) });
    } else if (phase === 'recording') {
      Speech.stop();
    }
  }, [phase, ttsEnabled, promptText, activeLanguage]);

  useEffect(() => () => {
    Speech.stop();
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

  // --- Preparing --------------------------------------------------------
  if (phase === 'requesting') {
    return (
      <Screen center>
        <ActivityIndicator color={colors.accent} />
        <AppText variant="caption" color={colors.textMuted} style={styles.preparing}>
          Getting the mic ready…
        </AppText>
      </Screen>
    );
  }

  const isRecording = phase === 'recording';
  const progress = Math.min(1, elapsedMs / (maxRecordingSeconds * 1000));

  return (
    <Screen>
      <Tag label={`PROMPT ${promptIndex + 1} OF ${total}`} />

      {/* Transparent coaching framing (Phase 3.2) */}
      {coachCategory ? (
        <View style={styles.coachBanner}>
          <AppText variant="caption" color={colors.accent}>
            🎯 Themed around {CATEGORY_LABELS[coachCategory].toLowerCase()} — your trickiest
            category lately.
          </AppText>
        </View>
      ) : null}

      <View style={styles.promptArea}>
        <AppText variant="title" center>
          {promptText}
        </AppText>
      </View>

      {phase === 'countdown' ? (
        <View style={styles.stage}>
          <View style={styles.ring}>
            <AppText variant="display" color={colors.accent}>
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
            <AppText variant="heading" color={colors.textMuted}>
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
                      ? colors.success
                      : colors.textFaint,
                },
              ]}
            />
          </View>

          {/* Progress toward the hard cap */}
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
          </View>
          <AppText variant="caption" color={colors.textFaint} center>
            {`Auto-stops on silence · max ${maxRecordingSeconds}s`}
          </AppText>
        </View>
      )}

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

const makeStyles = () => StyleSheet.create({
  coachBanner: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
  },
  promptArea: {
    flex: 1,
    justifyContent: 'center',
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
  progressTrack: {
    alignSelf: 'stretch',
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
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
