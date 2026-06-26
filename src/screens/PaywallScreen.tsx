import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../components';
import { colors, radius, spacing } from '../theme';
import { FREE_REPS_PER_DAY, useAppStore } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;

const BENEFITS = [
  'Unlimited reps — drill as much as you want',
  'Before/after voice comparison — hear yourself improve',
  'Your full coaching-insights history',
];

// Screen 8. Triggered after the free daily rep cap. v1 uses a simple boolean
// flag; a real payment processor follows (Build step 9). Authoritative cap is
// enforced server-side.
export function PaywallScreen({ navigation }: Props) {
  const setSubscribed = useAppStore((s) => s.setSubscribed);

  const subscribe = () => {
    setSubscribed(true);
    navigation.goBack();
  };

  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="caption" color={colors.accent}>
          {`YOU'VE HIT TODAY'S ${FREE_REPS_PER_DAY} FREE REPS`}
        </AppText>
        <AppText variant="title">Keep the reflex sharp</AppText>

        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b} style={styles.benefitRow}>
              <AppText variant="body" color={colors.success}>
                ✓
              </AppText>
              <AppText variant="body" style={styles.benefitText}>
                {b}
              </AppText>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.footer}>
        <Button label="Go unlimited" onPress={subscribe} />
        <Button
          label="Not now"
          variant="ghost"
          onPress={() => navigation.goBack()}
        />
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
  benefits: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
    marginTop: spacing.md,
  },
  benefitRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  benefitText: {
    flex: 1,
  },
  footer: {
    gap: spacing.sm,
  },
});
