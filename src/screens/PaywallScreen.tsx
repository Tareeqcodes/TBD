import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, useToast } from '../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../theme';
import { useAppStore } from '../store/useAppStore';
import {
  getPlans,
  purchase,
  restore,
  purchasesSupported,
  type PlanOption,
} from '../services/purchases';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;

const BENEFITS = [
  'Unlimited speaking reps + AI naturalness coaching',
  'Live rehearsal coach for real conversations',
  'Evening Review curveballs + before/after voice',
  'Every language   English, Spanish & more',
];

// Static fallback copy when live store prices aren't available (Expo Go / before
// the RevenueCat key is set). Real prices come from the store offering.
const FALLBACK_MONTHLY = '$4.99';
const FALLBACK_ANNUAL = '$39.99';

let styles: ReturnType<typeof makeStyles>;

export function PaywallScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const required = route.params?.required === true;
  const setSubscribed = useAppStore((s) => s.setSubscribed);
  const showToast = useToast();

  const [plans, setPlans] = useState<PlanOption[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPlans().then(setPlans);
  }, []);

  const onBuy = async (pkg: any) => {
    setBusy(true);
    const ok = await purchase(pkg);
    setBusy(false);
    if (ok && !required) navigation.goBack(); // required mode auto-switches to Main
  };

  const onRestore = async () => {
    setBusy(true);
    const ok = await restore();
    setBusy(false);
    if (ok) {
      if (!required) navigation.goBack();
    } else {
      showToast('No active subscription found to restore.');
    }
  };

  // Dev bypass — ONLY in Expo Go (where store IAP can't run). Never in a real
  // build, so a failed offering load can't be used to skip payment.
  const devContinue = () => {
    setSubscribed(true);
    if (!required) navigation.goBack();
  };

  const onPlan = (plan?: PlanOption) => {
    if (plan?.pkg) return onBuy(plan.pkg);
    if (!purchasesSupported) return devContinue(); // Expo Go only
    showToast('Couldn’t load plans — check your connection and try again.');
  };

  const annual = plans?.find((p) => p.period === 'annual');
  const monthly = plans?.find((p) => p.period === 'monthly');

  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="caption" color={colors.accent}>
          REFLEX PRO
        </AppText>
        <AppText variant="title">Sound natural in every conversation</AppText>

        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b} style={styles.benefitRow}>
              <AppText variant="body" color={colors.text}>
                ✓
              </AppText>
              <AppText variant="body" style={styles.benefitText}>
                {b}
              </AppText>
            </View>
          ))}
        </View>

        {plans === null ? (
          <ActivityIndicator color={colors.accent} style={styles.loading} />
        ) : (
          <View style={styles.plans}>
            <PlanCard
              label="Annual"
              price={annual?.priceString ?? FALLBACK_ANNUAL}
              cadence="/year"
              note={annual?.freeTrialLabel ? `${annual.freeTrialLabel} · best value` : 'Best value'}
              highlighted
              disabled={busy}
              onPress={() => onPlan(annual)}
            />
            <PlanCard
              label="Monthly"
              price={monthly?.priceString ?? FALLBACK_MONTHLY}
              cadence="/month"
              note={monthly?.freeTrialLabel}
              disabled={busy}
              onPress={() => onPlan(monthly)}
            />
          </View>
        )}

        {!purchasesSupported ? (
          <AppText variant="caption" color={colors.textFaint} center style={styles.devNote}>
            Store purchases run in a dev/production build  this is a dev bypass.
          </AppText>
        ) : null}
      </View>

      <View style={styles.footer}>
        {busy ? <ActivityIndicator color={colors.accent} /> : null}
        <Button label="Restore purchases" variant="ghost" onPress={onRestore} disabled={busy} />
        {!required ? (
          <Button label="Not now" variant="ghost" onPress={() => navigation.goBack()} disabled={busy} />
        ) : null}
      </View>
    </Screen>
  );
}

function PlanCard({
  label,
  price,
  cadence,
  note,
  highlighted,
  disabled,
  onPress,
}: {
  label: string;
  price: string;
  cadence: string;
  note?: string;
  highlighted?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${price} ${cadence}${note ? `, ${note}` : ''}`}
      style={[styles.plan, highlighted && styles.planHighlighted, disabled && styles.planDisabled]}
    >
      <View style={styles.planTop}>
        <AppText variant="heading">{label}</AppText>
        <AppText variant="heading" color={highlighted ? colors.accent : colors.text}>
          {price}
          <AppText variant="caption" color={colors.textMuted}>
            {' '}
            {cadence}
          </AppText>
        </AppText>
      </View>
      {note ? (
        <AppText variant="caption" color={highlighted ? colors.accent : colors.textMuted}>
          {note}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  benefits: {
    backgroundColor: colors.surface,
    ...shadows.card,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  benefitRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  benefitText: {
    flex: 1,
  },
  loading: {
    marginTop: spacing.lg,
  },
  plans: {
    gap: spacing.md,
    marginTop: spacing.sm,
  },
  plan: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  planHighlighted: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  planDisabled: {
    opacity: 0.5,
  },
  planTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  devNote: {
    marginTop: spacing.sm,
  },
  footer: {
    gap: spacing.sm,
    alignItems: 'stretch',
  },
});
