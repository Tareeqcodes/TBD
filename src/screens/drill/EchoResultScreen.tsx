import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Screen, AppText, Button, Icon } from '../../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { speak, stopSpeech } from '../../services/speech';
import { entitled } from '../../config/features';
import { gradePhrase, type GradePhraseResult } from '../../services/phrasingStore';
import { useAppStore } from '../../store/useAppStore';
import { haptics } from '../../lib/haptics';
import { logEvent } from '../../services/analytics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EchoResult'>;

// Echo = shadowing: hear the natural version, say it back, and get told whether
// it landed. It verifies the imitation against the target (grade_phrase) and
// nudges a retry until it's close — that's how a correction moves from
// "recognised" to "automatic". Deliberate practice, so it never touches the
// spaced-review schedule (no phrasingId passed).
type Verdict = 'checking' | 'pass' | 'close' | 'miss' | 'silent' | 'ungraded' | 'capped';

export function EchoResultScreen({ route, navigation }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { target, audioUri } = route.params;
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const userId = useAppStore((s) => s.userId);
  const isSubscribed = useAppStore((s) => s.isSubscribed);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);
  const [speaking, setSpeaking] = useState(false);
  const [verdict, setVerdict] = useState<Verdict>(audioUri ? 'checking' : 'ungraded');

  const pop = useRef(new Animated.Value(0)).current;

  // Grade the imitation once on mount.
  useEffect(() => {
    let active = true;
    (async () => {
      if (!audioUri) {
        // Nothing to grade (recording failed) — still reveal the disc.
        Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
        return;
      }
      const res: GradePhraseResult = await gradePhrase({
        audioUri,
        target,
        userId,
        subscribed: entitled(isSubscribed, 'unlimited_reps'),
      });
      if (!active) return;
      let v: Verdict;
      if (res.status === 'no_speech') v = 'silent';
      else if (res.status === 'ok' && res.pass) v = 'pass';
      else if (res.status === 'ok' && (res.closeness ?? 0) >= 0.4) v = 'close';
      else if (res.status === 'ok') v = 'miss';
      else if (res.status === 'rep_limit') v = 'capped'; // free daily cap hit
      else v = 'ungraded'; // offline / not configured — don't punish the user
      setVerdict(v);
      if (v === 'capped') logEvent('paywall_hit', { source: 'echo_cap' });
      logEvent('echo_completed', { pass: v === 'pass', closeness: res.closeness ?? null });
      if (v === 'pass') haptics.success();
      else haptics.light();
      Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
    })();
    return () => {
      active = false;
    };
  }, [audioUri, target, userId, isSubscribed, pop]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    return () => {
      stopSpeech();
    };
  }, []);

  const landed = verdict === 'pass';
  const capped = verdict === 'capped';
  const copy = VERDICT_COPY[verdict];
  const discIcon = landed ? 'check' : capped ? 'lock' : 'rotate-ccw';

  const playMine = () => {
    if (!audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };

  const hearModel = () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speak(target, { language: activeLanguage, onDone: () => setSpeaking(false) });
  };

  const echoAgain = () =>
    navigation.replace('DrillSession', {
      mode: 'speed_round',
      sessionLength: 'quick',
      echoTarget: target,
    });

  return (
    <Screen>
      <View style={styles.body}>
        {verdict === 'checking' ? (
          <View style={[styles.check, styles.checkNeutral]}>
            <ActivityIndicator color={colors.onLime} />
          </View>
        ) : (
          <Animated.View
            style={[styles.check, !landed && styles.checkMiss, { transform: [{ scale: pop }] }]}
          >
            <Icon name={discIcon} size={38} color={colors.onLime} />
          </Animated.View>
        )}
        <AppText variant="largeTitle" center style={styles.title}>
          {copy.title}
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          {copy.sub}
        </AppText>

        <View style={styles.card}>
          <AppText variant="overline" color={colors.onLime}>
            THE NATURAL VERSION
          </AppText>
          <AppText variant="title" color={colors.onLime} style={styles.target}>
            "{target}"
          </AppText>
          <View style={styles.actions}>
            <Pressable onPress={hearModel} style={styles.inkBtn} accessibilityRole="button" accessibilityLabel="Hear the natural version">
              <Icon name={speaking ? 'square' : 'play'} size={15} color={colors.lime} />
              <AppText variant="label" color={colors.lime}>
                {speaking ? 'Stop' : 'Hear it'}
              </AppText>
            </Pressable>
            {audioUri ? (
              <Pressable onPress={playMine} style={styles.whiteBtn} accessibilityRole="button" accessibilityLabel="Play your echo">
                <Icon name={status.playing ? 'pause' : 'mic'} size={15} color={colors.text} />
                <AppText variant="label" color={colors.text}>
                  {status.playing ? 'Pause' : 'Hear yours'}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      <View style={styles.footer}>
        {capped ? (
          // Out of free checks — echoing again just re-hits the cap, so the
          // upgrade is the primary path.
          <Button label="Go Pro" variant="primary" icon="star" onPress={() => navigation.navigate('Paywall')} />
        ) : (
          /* On a miss, echoing again is the primary action; on a pass it's optional. */
          <Button
            label="Echo again"
            variant={landed ? 'secondary' : 'primary'}
            icon="rotate-ccw"
            onPress={echoAgain}
          />
        )}
        <Button label="Done" variant={landed ? 'primary' : 'secondary'} onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}

const VERDICT_COPY: Record<Verdict, { title: string; sub: string }> = {
  checking: { title: 'One sec…', sub: 'Checking how that landed.' },
  pass: { title: 'Nailed it.', sub: "Say it a couple more times and it's yours." },
  close: { title: 'So close.', sub: 'Listen to the natural version, then echo it once more.' },
  miss: { title: 'Give it another go.', sub: 'Hear the natural version, then say it back as closely as you can.' },
  silent: { title: "Didn't catch that.", sub: 'Tap Echo again and say it out loud.' },
  ungraded: { title: 'That landed.', sub: 'Compare yours with the natural version, and say it a couple more times.' },
  capped: { title: "That's today's free reps.", sub: 'Go Pro for unlimited Echo and speed rounds — or come back tomorrow.' },
};

const makeStyles = () =>
  StyleSheet.create({
    body: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    check: {
      width: 86,
      height: 86,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    checkNeutral: { backgroundColor: colors.lime },
    checkMiss: { backgroundColor: colors.coral },
    title: { marginTop: spacing.lg },
    sub: { marginTop: spacing.sm, maxWidth: 300 },
    card: {
      alignSelf: 'stretch',
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      borderRadius: radius.xl,
      padding: spacing.lg,
      marginTop: spacing.xl,
      gap: spacing.sm,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    target: { color: colors.onLime, lineHeight: 27 },
    actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
    inkBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingVertical: spacing.sm + 2,
    },
    whiteBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      paddingVertical: spacing.sm + 2,
    },
    footer: { gap: spacing.sm },
  });
