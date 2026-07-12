import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Welcome'>;

let styles: ReturnType<typeof makeStyles>;

export function WelcomeScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  return (
    <Screen>
      <View style={styles.body}>
        {/* Segmented progress bar (mockup) */}
        <View style={styles.segments}>
          <View style={[styles.seg, styles.segActive]} />
          <View style={styles.seg} />
          <View style={styles.seg} />
        </View>

        <AppText variant="display" style={styles.headline}>
          Practice{'\n'}speaking,{'\n'}out loud.
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          Real scenarios. A short timer. You speak, and we tell you how well you
          got the message across.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          label="🎙  Try one — free"
          onPress={() => navigation.navigate('LanguageSelection')}
        />
        <AppText variant="caption" color={colors.textFaint} center style={styles.fine}>
          No account needed yet.
        </AppText>
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  segments: {
    flexDirection: 'row',
    gap: spacing.xs + 1,
    marginBottom: spacing.lg,
  },
  seg: {
    width: 14,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  segActive: {
    width: 34,
    backgroundColor: colors.accent,
  },
  headline: {
    lineHeight: 38,
    marginBottom: spacing.md,
  },
  sub: {
    lineHeight: 24,
  },
  footer: {
    gap: spacing.xs,
  },
  fine: {
    marginTop: spacing.sm,
  },
});
