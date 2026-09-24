import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Screen, AppText, Button, Icon } from '../../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { speak, stopSpeech } from '../../services/speech';
import { useAppStore } from '../../store/useAppStore';
import { haptics } from '../../lib/haptics';
import { logEvent } from '../../services/analytics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EchoResult'>;

// Echo is deliberate practice, not a graded rep: re-recording the natural
// phrasing so it "lands in your mouth". We keep it instant and always free —
// no analysis cost, no daily-cap hit — and let the user compare their echo with
// the model straight away.
export function EchoResultScreen({ route, navigation }: Props) {
  const styles = useThemedStyles(makeStyles);
  const { target, audioUri } = route.params;
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  const player = useAudioPlayer(audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);
  const [speaking, setSpeaking] = useState(false);

  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    haptics.success();
    logEvent('echo_completed', {});
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 90, useNativeDriver: true }).start();
  }, [pop]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    return () => {
      stopSpeech();
    };
  }, []);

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

  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View
          style={[
            styles.check,
            { transform: [{ scale: pop }] },
          ]}
        >
          <Icon name="check" size={40} color={colors.onLime} />
        </Animated.View>
        <AppText variant="largeTitle" center style={styles.title}>
          That landed.
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          Say it a couple more times and it's yours. Compare yours with the natural version.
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
        <Button
          label="Echo again"
          variant="secondary"
          icon="rotate-ccw"
          onPress={() =>
            navigation.replace('DrillSession', {
              mode: 'speed_round',
              sessionLength: 'quick',
              echoTarget: target,
            })
          }
        />
        <Button label="Done" onPress={() => navigation.goBack()} />
      </View>
    </Screen>
  );
}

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
