import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Stepper, WaveBars } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { demoScenario } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { useDrillSession, type RepMeta } from '../../hooks/useDrillSession';
import { formatClock } from '../../lib/metrics';
import { PrimaryPill, GhostLink } from './parts';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'FirstScenario'>;

let styles: ReturnType<typeof makeStyles>;

// The first rep — Studio light instrument on the paper ground (matches the
// redesign; the app's own drill later uses the dark instrument).
export function FirstScenarioScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const countdownSeconds = useAppStore((s) => s.countdownSeconds);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const demo = demoScenario(activeLanguage);

  const onDone = useCallback(
    (uri: string | null, meta: RepMeta) => {
      navigation.replace('Result', {
        audioUri: uri,
        reflexMs: meta.reflexMs,
        durationMs: meta.durationMs,
      });
    },
    [navigation]
  );

  const { phase, countdownValue, elapsedMs, stop } = useDrillSession({
    countdownSeconds,
    maxRecordingSeconds: demo.maxSeconds,
    onComplete: onDone,
  });

  if (phase === 'denied') {
    return (
      <Screen>
        <Stepper step={4} total={5} />
        <View style={styles.body}>
          <AppText style={styles.headline}>Microphone is off</AppText>
          <AppText variant="body" color={colors.textMuted} style={styles.sub}>
            Enable the mic in Settings to record your rep.
          </AppText>
        </View>
        <PrimaryPill label="Open Settings" onPress={() => Linking.openSettings()} />
        <GhostLink label="Go back" onPress={() => navigation.goBack()} />
      </Screen>
    );
  }

  if (phase === 'requesting') {
    return (
      <Screen>
        <Stepper step={4} total={5} />
        <View style={[styles.body, styles.center]}>
          <ActivityIndicator color={colors.text} />
          <AppText variant="caption" color={colors.textFaint} style={styles.mt}>
            Getting the mic ready…
          </AppText>
        </View>
      </Screen>
    );
  }

  const isRecording = phase === 'recording';

  return (
    <Screen>
      <Stepper step={4} total={5} />

      <View style={styles.body}>
        <View style={styles.tag}>
          <AppText variant="caption" color={colors.text} style={styles.tagText}>
            {demo.label}
          </AppText>
        </View>
        <View style={styles.cueArea}>
          <AppText style={styles.cue}>{demo.prompt}</AppText>
        </View>

        {phase === 'countdown' ? (
          <View style={styles.stage}>
            <View style={styles.countWrap}>
              <View style={styles.countRing} />
              <View style={styles.disc}>
                <AppText style={styles.discNum}>{countdownValue}</AppText>
              </View>
            </View>
            <AppText variant="caption" color={colors.textMuted}>
              Breathe. Speak when it lands.
            </AppText>
          </View>
        ) : (
          <View style={styles.stage}>
            <View style={styles.recRow}>
              <View style={styles.recDot} />
              <AppText variant="caption" color={colors.coral} style={styles.listening}>
                LISTENING
              </AppText>
              <AppText variant="caption" color={colors.textMuted} mono>
                {formatClock(elapsedMs)}
              </AppText>
            </View>
            {/* Ink+lime alternating bars — matches the mock. */}
            <WaveBars height={84} palette={[colors.text, colors.text, colors.lime]} />
            <AppText variant="caption" color={colors.textMuted}>
              Stops on its own when you stop · max {demo.maxSeconds}s
            </AppText>
          </View>
        )}
      </View>

      <PrimaryPill label="Done speaking" onPress={stop} disabled={!isRecording} />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1 },
    center: { alignItems: 'center', justifyContent: 'center' },
    mt: { marginTop: spacing.sm },
    headline: {
      fontSize: 33,
      lineHeight: 37,
      letterSpacing: -1.1,
      fontFamily: fonts.extrabold,
      marginTop: spacing.xl,
    },
    sub: { marginTop: spacing.md, lineHeight: 24 },

    tag: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md - 3,
      paddingVertical: 6,
      marginTop: spacing.sm,
    },
    tagText: { fontFamily: fonts.extrabold, letterSpacing: 1.4, fontSize: 11 },

    cueArea: { flex: 1, justifyContent: 'center' },
    cue: {
      fontSize: 25,
      lineHeight: 33,
      letterSpacing: -0.4,
      fontFamily: fonts.semibold,
      color: colors.text,
    },

    stage: { alignItems: 'center', gap: spacing.md, paddingBottom: spacing.sm },
    countWrap: { width: 146, height: 146, alignItems: 'center', justifyContent: 'center' },
    countRing: {
      position: 'absolute',
      inset: 0,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
    },
    disc: {
      width: 110,
      height: 110,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    discNum: {
      fontFamily: fonts.mono,
      fontSize: 50,
      lineHeight: 54,
      color: colors.onLime,
      includeFontPadding: false,
      textAlign: 'center',
    },

    recRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    recDot: { width: 9, height: 9, borderRadius: radius.pill, backgroundColor: colors.coral },
    listening: { fontFamily: fonts.extrabold, letterSpacing: 1.2 },
  });
