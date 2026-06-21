import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'BaselineDiagnostic'>;

// Optional "before" reference point. Completing (or skipping) ends onboarding,
// which swaps the Root navigator over to the main tabs.
export function BaselineDiagnosticScreen(_props: Props) {
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="caption" color={colors.accent}>
          OPTIONAL · BASELINE
        </AppText>
        <AppText variant="title">Set a personal "before"</AppText>
        <AppText variant="body" color={colors.textMuted}>
          Two quick prompts — one untimed, one timed — give you a reference point
          to measure progress against. This is a stub for now.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button label="Take baseline" onPress={completeOnboarding} />
        <Button label="Skip for now" variant="ghost" onPress={completeOnboarding} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  footer: {
    gap: spacing.sm,
  },
});
