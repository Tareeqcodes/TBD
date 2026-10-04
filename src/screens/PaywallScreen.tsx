import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon, useToast } from '../components';
import { fonts, radius, spacing } from '../theme';
import { useAppStore } from '../store/useAppStore';
import { APP_NAME } from '../constants/brand';
import {
  getPlans,
  purchase,
  restore,
  purchasesSupported,
  type PlanOption,
} from '../services/purchases';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Paywall'>;

// The paywall is a dark "focus surface" — it stays dark in both themes, so its
// colors are fixed rather than pulled from the palette.
const INK = '#171512';
const PAPER = '#FDFBF4';
const LIME = '#C8F04A';
const MUTED = '#9A9488';

const BENEFITS = [
  'Unlimited daily practice  no 5-a-day cap',
  'Longer sets  8, 12 & 20-cue drills',
  'Live Rehearsal  hold a real conversation',
  'Hear your before & after',
  'Add more languages  a separate course each',
];

const FALLBACK_MONTHLY = '$14.99';
const FALLBACK_ANNUAL = '$99.99';

// Context-driven headline — makes the paywall land as a direct answer to what
// the user just tapped (vs. a generic upsell).
const HEADLINES: Record<string, string> = {
  long_sessions: 'Go longer\nwith Pro.',
  before_after: 'Hear your\nprogress.',
  live_rehearsal: 'Rehearse it\nlive.',
};

export function PaywallScreen({ route, navigation }: Props) {
  const required = route.params?.required === true;
  const context = route.params?.context;
  const headline = (context && HEADLINES[context]) || 'Say it right\nbefore it matters.';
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
    if (ok && !required) navigation.goBack();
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

  // Dev bypass — ONLY in Expo Go (where store IAP can't run).
  const devContinue = () => {
    setSubscribed(true);
    if (!required) navigation.goBack();
  };

  const onPlan = (plan?: PlanOption) => {
    if (plan?.pkg) return onBuy(plan.pkg);
    if (!purchasesSupported) return devContinue();
    showToast('Couldn’t load plans — check your connection and try again.');
  };

  const annual = plans?.find((p) => p.period === 'annual');
  const monthly = plans?.find((p) => p.period === 'monthly');
  const ctaLabel = annual?.freeTrialLabel
    ? `Start ${annual.freeTrialLabel.toLowerCase()}`
    : 'Start free trial';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {!required ? (
        <Pressable
          onPress={() => navigation.goBack()}
          style={styles.notNow}
          accessibilityRole="button"
          accessibilityLabel="Not now"
        >
          <AppText variant="label" color={MUTED}>
            Not now
          </AppText>
        </Pressable>
      ) : null}

      <View style={styles.body}>
        <View style={styles.proPill}>
          <AppText variant="overline" color={INK}>
            {APP_NAME.toUpperCase()} PRO
          </AppText>
        </View>
        <AppText color={PAPER} style={styles.headline}>
          {headline}
        </AppText>

        <View style={styles.benefits}>
          {BENEFITS.map((b) => (
            <View key={b} style={styles.benefitRow}>
              <View style={styles.tick}>
                <Icon name="check" size={13} color={INK} />
              </View>
              <AppText variant="body" color={PAPER} style={styles.benefitText}>
                {b}
              </AppText>
            </View>
          ))}
        </View>

        {plans === null ? (
          <ActivityIndicator color={LIME} style={styles.loading} />
        ) : (
          <View style={styles.plans}>
            <PlanCard
              label="ANNUAL"
              price={annual?.priceString ?? FALLBACK_ANNUAL}
              note={annual?.freeTrialLabel ? `${annual.freeTrialLabel} · save 44%` : 'Best value'}
              highlighted
              disabled={busy}
              onPress={() => onPlan(annual)}
            />
            <PlanCard
              label="MONTHLY"
              price={monthly?.priceString ?? FALLBACK_MONTHLY}
              note="per month"
              disabled={busy}
              onPress={() => onPlan(monthly)}
            />
          </View>
        )}

        {!purchasesSupported ? (
          <AppText variant="caption" color={MUTED} center style={styles.devNote}>
            Store purchases run in a dev/production build — this is a dev bypass.
          </AppText>
        ) : null}
      </View>

      <View style={styles.footer}>
        <Pressable
          onPress={() => onPlan(annual)}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          style={[styles.cta, busy && styles.ctaDisabled]}
        >
          {busy ? (
            <ActivityIndicator color={INK} />
          ) : (
            <AppText variant="heading" color={INK}>
              {ctaLabel}
            </AppText>
          )}
        </Pressable>
        <Pressable onPress={onRestore} disabled={busy} style={styles.restore} accessibilityRole="button" accessibilityLabel="Restore purchases">
          <AppText variant="caption" color={MUTED}>
            Restore purchases
          </AppText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function PlanCard({
  label,
  price,
  note,
  highlighted,
  disabled,
  onPress,
}: {
  label: string;
  price: string;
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
      accessibilityLabel={`${label}, ${price}${note ? `, ${note}` : ''}`}
      style={[styles.plan, highlighted && styles.planHighlighted, disabled && styles.planDisabled]}
    >
      <AppText variant="overline" color={highlighted ? INK : MUTED}>
        {label}
      </AppText>
      <AppText color={highlighted ? INK : PAPER} style={styles.planPrice} mono>
        {price}
      </AppText>
      {note ? (
        <AppText variant="caption" color={highlighted ? INK : MUTED} style={styles.planNote}>
          {note}
        </AppText>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: INK,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  notNow: { alignSelf: 'flex-end', padding: spacing.sm },
  body: { flex: 1, justifyContent: 'center' },
  proPill: {
    alignSelf: 'flex-start',
    backgroundColor: LIME,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  headline: {
    fontFamily: fonts.extrabold,
    fontSize: 36,
    lineHeight: 40,
    letterSpacing: -1.2,
    marginTop: spacing.md,
  },
  benefits: { marginTop: spacing.xl, gap: spacing.md },
  benefitRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  tick: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    backgroundColor: LIME,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  benefitText: { flex: 1 },
  loading: { marginTop: spacing.xl },
  plans: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xl },
  plan: {
    flex: 1,
    borderWidth: 2,
    borderColor: 'rgba(253,251,244,0.2)',
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
  },
  planHighlighted: {
    borderColor: LIME,
    backgroundColor: LIME,
  },
  planPrice: { fontSize: 26, lineHeight: 34, letterSpacing: -1, marginTop: 4 },
  planNote: {},
  planDisabled: { opacity: 0.5 },
  devNote: { marginTop: spacing.md },
  footer: { gap: spacing.sm },
  cta: {
    backgroundColor: LIME,
    borderRadius: radius.pill,
    paddingVertical: spacing.md + 1,
    alignItems: 'center',
  },
  ctaDisabled: { opacity: 0.6 },
  restore: { alignItems: 'center', paddingVertical: spacing.xs },
});
