import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Stepper, Icon } from '../../components';
import { colors, fonts, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { PrimaryPill } from './parts';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Welcome'>;

let styles: ReturnType<typeof makeStyles>;

export function WelcomeScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);

  // Breathe pulse on the lime mark.
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1700, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] });

  return (
    <Screen>
      <Stepper step={1} total={5} />
      <View style={styles.body}>
        <Animated.View style={[styles.disc, { transform: [{ scale }] }]}>
          <Icon name="mic" size={54} color={colors.onLime} />
        </Animated.View>
        <AppText style={styles.headline}>
          Practice{'\n'}speaking,{'\n'}out loud.
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          Real scenarios, a short timer. You speak  we tell you how natural it sounded and how to
          say it better.
        </AppText>
      </View>

      <View style={styles.footer}>
        <PrimaryPill label="Try one " onPress={() => navigation.navigate('LanguageSelection')} />
        
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1, justifyContent: 'center' },
    disc: {
      width: 118,
      height: 118,
      borderRadius: 32,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...stickerShadow(colors.borderStrong, 7, 7),
    },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 39,
      lineHeight: 42,
      letterSpacing: -1.4,
      marginTop: spacing.xl,
    },
    sub: { marginTop: spacing.md, lineHeight: 24 },
    footer: { gap: spacing.xs },
    fine: { marginTop: spacing.md },
  });
