import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Icon, Stepper } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { demoScenario } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import { analyzeRep } from '../../services/repAnalysis';
import { entitled } from '../../config/features';
import { speak, stopSpeech } from '../../services/speech';
import { PrimaryPill, GhostLink } from './parts';
import type { RepAnalysis, RepFeedback } from '../../types/feedback';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Result'>;

// A gentle heuristic — if the coach didn't return issues, we still frame the
// result honestly. Copy pulled from the redesign.
const DEFAULT_ALT = "\"No, that's all thanks — is it okay if I sit over there?\"";

let styles: ReturnType<typeof makeStyles>;

export function ResultScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { audioUri } = route.params;
  const setSignedIn = useAppStore((s) => s.setSignedIn);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const [analysis, setAnalysis] = useState<RepAnalysis | null>(null);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    return () => {
      stopSpeech();
    };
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

  const keepGoing = () => {
    setSignedIn(true);
    navigation.navigate('Focus');
  };
  const retry = () => navigation.replace('FirstScenario');

  // Extract the pieces we render regardless of whether analysis succeeded (so
  // the screen always reads as Studio, never as an empty error state).
  const ok = analysis?.status === 'ok' ? analysis : null;
  const feedback: RepFeedback | null = ok?.feedback ?? null;
  const alt = feedback?.suggested_alternative_phrasing || null;
  const issues = (feedback?.naturalness_issues ?? []).slice(0, 2);
  const noSpeech = analysis?.status === 'no_speech';

  const headline = noSpeech
    ? "Didn't catch\nthat one."
    : issues.length >= 2
      ? 'Clear — with two\nhabits to swap.'
      : issues.length === 1
        ? 'Clear — with one\nhabit to swap.'
        : 'Sounded natural.';

  const hearAlt = () => alt && speak(alt, { language: activeLanguage });
  const playMine = () => {
    if (!audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };

  return (
    <Screen scroll>
      <Stepper step={5} total={5} />

      <AppText variant="overline" color={colors.textFaint} style={styles.eyebrow}>
        YOUR FIRST READ
      </AppText>
      <AppText style={styles.headline}>{headline}</AppText>

      {analysis == null ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
          <AppText variant="caption" color={colors.textMuted} style={styles.mt}>
            Scoring your rep…
          </AppText>
        </View>
      ) : (
        <>
          <View style={styles.sayCard}>
            <AppText variant="overline" color={colors.onLime}>
              SAY IT LIKE THIS
            </AppText>
            <AppText style={styles.sayText} color={colors.onLime}>
              {alt ? `"${alt}"` : DEFAULT_ALT}
            </AppText>
            <View style={styles.sayActions}>
              <Pressable
                onPress={hearAlt}
                disabled={!alt}
                accessibilityRole="button"
                accessibilityLabel="Hear the natural version"
                style={[styles.inkBtn, !alt && styles.btnDisabled]}
              >
                <Icon name="play" size={14} color={colors.lime} />
                <AppText variant="label" color={colors.lime}>
                  Hear it
                </AppText>
              </Pressable>
              <Pressable
                onPress={playMine}
                disabled={!audioUri}
                accessibilityRole="button"
                accessibilityLabel="Echo your recording"
                style={[styles.whiteBtn, !audioUri && styles.btnDisabled]}
              >
                <Icon name={status.playing ? 'pause' : 'mic'} size={14} color={colors.text} />
                <AppText variant="label" color={colors.text}>
                  {status.playing ? 'Pause' : 'Echo it'}
                </AppText>
              </Pressable>
            </View>
          </View>

          {issues.length > 0 ? (
            <View style={styles.swaps}>
              {issues.map((iss, i) => (
                <View key={i} style={styles.swap}>
                  <AppText variant="body">
                    <AppText variant="body" color={colors.textFaint} style={styles.strike}>
                      "{iss.said}"
                    </AppText>
                    {'  →  '}
                    <AppText variant="body" color={colors.text} style={styles.better}>
                      "{iss.better}"
                    </AppText>
                  </AppText>
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}

      <View style={styles.footer}>
        {noSpeech ? (
          <>
            <PrimaryPill label="Try again" onPress={retry} />
            <GhostLink label="Skip" onPress={keepGoing} />
          </>
        ) : (
          <PrimaryPill label="Keep going" onPress={keepGoing} />
        )}
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    eyebrow: { marginTop: spacing.lg },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 33,
      lineHeight: 37,
      letterSpacing: -1.1,
      marginTop: spacing.xs,
    },

    loading: { marginTop: spacing.xl, alignItems: 'flex-start', gap: spacing.sm },
    mt: { marginTop: spacing.xs },

    sayCard: {
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      borderRadius: radius.xl,
      padding: spacing.md + 2,
      marginTop: spacing.lg,
      gap: spacing.sm,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    sayText: { fontSize: 19, lineHeight: 26, letterSpacing: -0.2, fontFamily: fonts.semibold },
    sayActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
    inkBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingVertical: spacing.sm + 1,
    },
    whiteBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      paddingVertical: spacing.sm + 1,
    },
    btnDisabled: { opacity: 0.5 },

    swaps: { marginTop: spacing.md, gap: spacing.xs + 1 },
    swap: {
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.border,
      borderRadius: 16,
      paddingVertical: spacing.sm + 3,
      paddingHorizontal: spacing.md - 1,
    },
    strike: { textDecorationLine: 'line-through' },
    better: { fontFamily: fonts.bold },

    footer: { marginTop: spacing.xl, gap: spacing.xs },
  });
