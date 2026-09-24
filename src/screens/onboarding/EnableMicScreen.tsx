import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Stepper, Icon } from '../../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { PrimaryPill, GhostLink } from './parts';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'EnableMic'>;

// The real mic prompt fires on the first actual recording (expo-audio) — this
// screen frames why, one step before the ask.
let styles: ReturnType<typeof makeStyles>;

export function EnableMicScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);

  // The lime disc has a pulsing ring behind it.
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(ring, { toValue: 1, duration: 2400, useNativeDriver: true })
    );
    loop.start();
    return () => loop.stop();
  }, [ring]);

  const go = () => navigation.navigate('FirstScenario');

  return (
    <Screen>
      <Stepper step={3} total={5} />
      <View style={styles.body}>
        <View style={styles.stack}>
          
          <View style={styles.disc}>
            <Icon name="mic" size={46} color={colors.onLime} />
          </View>
        </View>
        <AppText style={styles.headline}>
          Your first cue is{'\n'}ready. We just{'\n'}need the mic.
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          Recordings are analysed for your feedback and stay on your device. Nothing is uploaded to
          a profile there isn't one.
        </AppText>
      </View>

      <PrimaryPill label="Allow microphone" onPress={go} />
      <GhostLink label="Not now" onPress={go} />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1, justifyContent: 'center' },
    stack: {
      width: 132,
      height: 132,
      alignItems: 'center',
      justifyContent: 'center',
      alignSelf: 'flex-start',
    },
    ring: {
      position: 'absolute',
      inset: 6,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
    },
    disc: {
      width: 104,
      height: 104,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...stickerShadow(colors.borderStrong, 6, 6),
    },
    headline: {
      fontSize: 33,
      lineHeight: 37,
      letterSpacing: -1.1,
      fontWeight: '800' as const,
      marginTop: spacing.xl,
    },
    sub: { marginTop: spacing.md, lineHeight: 24 },
  });
