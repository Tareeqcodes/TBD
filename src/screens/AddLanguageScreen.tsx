import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppText, Icon, useToast } from '../components';
import { colors, fonts, radius, spacing, useThemedStyles, useThemeScheme } from '../theme';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../constants/languages';
import { entitled } from '../config/features';
import { useAppStore, type Language } from '../store/useAppStore';
import { getPlans, purchase, purchasesSupported, type PlanOption } from '../services/purchases';
import type { RootStackParamList } from '../navigation/types';

// 13d — add a language (Pro). Picker is Spanish-only for now (more coming). On
// success: add the course + hand off to the switching screen (13e). Shared
// streak, so the copy promises separate progress/phrasebook, not separate streaks.
// A one-line meta for each language the user doesn't have yet.
const LANG_META_LINE: Record<Language, string> = {
  en: 'British · American · Australian',
  es: 'Latin American · Castilian',
};

let styles: ReturnType<typeof makeStyles>;

export function AddLanguageScreen() {
  styles = useThemedStyles(makeStyles);
  const scheme = useThemeScheme();
  // The ink CTA inverts to cream in dark; its lime content must become ink there.
  const ctaFg = scheme === 'dark' ? colors.onAccent : colors.lime;
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const showToast = useToast();
  const owned = useAppStore((s) => s.languages);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const addLanguage = useAppStore((s) => s.addLanguage);
  const setSubscribed = useAppStore((s) => s.setSubscribed);
  const hasPro = entitled(isSubscribed, 'extra_languages');

  const addable = LANGUAGE_ORDER.filter((l) => !owned.includes(l));
  const [picked, setPicked] = useState<Language | null>(addable[0] ?? null);
  const [plans, setPlans] = useState<PlanOption[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPlans().then(setPlans);
  }, []);

  const annual = plans?.find((p) => p.period === 'annual');
  const monthly = plans?.find((p) => p.period === 'monthly');
  const monthlyPrice = monthly?.priceString || '$14.99';
  const annualPrice = annual?.priceString || '$99.99';
  const trial = annual?.freeTrialLabel || monthly?.freeTrialLabel || '7 days free';

  const activate = (lng: Language) => {
    addLanguage(lng);
    navigation.replace('SwitchingHandoff', { to: lng });
  };

  const onStart = async () => {
    if (!picked || busy) return;
    // Already entitled → just add. Otherwise purchase first.
    if (hasPro) return activate(picked);
    setBusy(true);
    if (!purchasesSupported) {
      // Dev/Expo Go: can't run store IAP — unlock locally so the flow is testable.
      setSubscribed(true);
      setBusy(false);
      return activate(picked);
    }
    const pkg = annual?.pkg ?? monthly?.pkg;
    if (!pkg) {
      setBusy(false);
      showToast('Couldn’t load plans — check your connection and try again.');
      return;
    }
    const ok = await purchase(pkg);
    setBusy(false);
    if (ok) activate(picked);
  };

  const pickedMeta = picked ? LANGUAGE_META[picked] : null;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={styles.back} accessibilityRole="button" accessibilityLabel="Back">
          <Icon name="chevron-left" size={18} color={colors.text} />
          <AppText variant="label" color={colors.textMuted}>Languages</AppText>
        </Pressable>
        <View style={styles.proPill}>
          <AppText style={styles.proText}>PRO</AppText>
        </View>
      </View>

      <View style={styles.body}>
        <AppText variant="overline" color={colors.textFaint} style={styles.overline}>
          ADD A SECOND TONGUE
        </AppText>
        <AppText style={styles.headline}>Two tongues,{'\n'}one streak.</AppText>
        <AppText style={styles.sub}>
          Keep {LANGUAGE_META[activeLanguage].label} and add another. Progress and phrasebook stay
          separate — your streak counts both.
        </AppText>

        <AppText variant="overline" color={colors.textFaint} style={styles.pickLabel}>
          PICK YOURS
        </AppText>
        {addable.map((l) => {
          const on = picked === l;
          const m = LANGUAGE_META[l];
          return (
            <Pressable
              key={l}
              onPress={() => setPicked(l)}
              style={[styles.pickRow, on && styles.pickRowOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={m.label}
            >
              <AppText style={[styles.pickCode, { color: on ? colors.onLime : colors.text }]}>{m.short}</AppText>
              <View style={styles.flex1}>
                <AppText style={[styles.pickName, { color: on ? colors.onLime : colors.text }]}>{m.label}</AppText>
                <AppText style={[styles.pickMeta, { color: on ? INK_MUTED : colors.textFaint }]}>{LANG_META_LINE[l]}</AppText>
              </View>
              <View style={[styles.pickDot, on ? styles.pickDotOn : styles.pickDotOff]}>
                {on ? <Icon name="check" size={12} color={PAPER} /> : null}
              </View>
            </Pressable>
          );
        })}
        <AppText style={styles.soon}>More languages coming soon.</AppText>
      </View>

      <View style={styles.footer}>
        {!hasPro ? (
          <View style={styles.priceRow}>
            <View>
              <AppText style={styles.price}>
                {monthlyPrice}
                <AppText style={styles.priceUnit}> /mo</AppText>
              </AppText>
              <AppText style={styles.priceSub}>{trial} · cancel anytime</AppText>
            </View>
            <View style={styles.priceRight}>
              <AppText style={styles.annual}>or {annualPrice}/yr</AppText>
            </View>
          </View>
        ) : null}
        <Pressable
          onPress={onStart}
          disabled={busy || !picked}
          accessibilityRole="button"
          accessibilityLabel={pickedMeta ? `Start ${pickedMeta.label}` : 'Start'}
          style={({ pressed }) => [styles.cta, (busy || !picked) && styles.ctaDisabled, pressed && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator color={ctaFg} />
          ) : (
            <>
              <Icon name="star" size={15} color={ctaFg} />
              <AppText style={[styles.ctaLabel, { color: ctaFg }]}>
                {hasPro ? `Start ${pickedMeta?.label ?? ''}` : `Start ${pickedMeta?.label ?? ''} with Pro`}
              </AppText>
            </>
          )}
        </Pressable>
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel={`Keep ${LANGUAGE_META[activeLanguage].label} only`}>
          <AppText style={styles.notNow}>Not now, keep {LANGUAGE_META[activeLanguage].label} only</AppText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

// Fixed colors for always-lime/ink chips (dark-safe regardless of theme).
const INK = '#171512';
const INK_MUTED = 'rgba(23,21,18,0.6)';
const PAPER = '#FDFBF4';

const makeStyles = () =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    proPill: { backgroundColor: INK, borderRadius: 5, paddingHorizontal: 9, paddingVertical: 5 },
    proText: { fontFamily: fonts.mono, fontSize: 9.5, letterSpacing: 1.6, color: colors.lime },

    body: { flex: 1 },
    overline: { marginTop: spacing.xl, letterSpacing: 2 },
    headline: { fontFamily: fonts.extrabold, fontSize: 34, lineHeight: 36, letterSpacing: -1.3, color: colors.text, marginTop: spacing.sm },
    sub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: spacing.sm + 2, maxWidth: 330 },

    pickLabel: { marginTop: spacing.xl, letterSpacing: 2, marginBottom: spacing.xs },
    pickRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md - 2,
      paddingHorizontal: spacing.md,
      borderRadius: 12,
      borderWidth: 1.5,
      borderColor: colors.border,
      marginBottom: spacing.sm,
    },
    pickRowOn: { backgroundColor: colors.lime, borderColor: colors.borderStrong },
    pickCode: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.9, width: 42 },
    pickName: { fontFamily: fonts.bold, fontSize: 15.5, letterSpacing: -0.2 },
    pickMeta: { fontFamily: fonts.medium, fontSize: 11.5, marginTop: 2 },
    pickDot: { width: 22, height: 22, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
    pickDotOn: { backgroundColor: '#171512' },
    pickDotOff: { borderWidth: 1.5, borderColor: colors.border },
    soon: { fontFamily: fonts.medium, fontSize: 12, color: colors.textFaint, marginTop: spacing.xs },
    flex1: { flex: 1, minWidth: 0 },

    footer: { paddingTop: spacing.md },
    priceRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 2, paddingBottom: spacing.md },
    price: { fontFamily: fonts.extrabold, fontSize: 24, letterSpacing: -0.8, color: colors.text },
    priceUnit: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textFaint },
    priceSub: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textMuted, marginTop: 4 },
    priceRight: { alignItems: 'flex-end' },
    annual: { fontFamily: fonts.extrabold, fontSize: 12, color: colors.text },

    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingVertical: spacing.md + 1,
    },
    ctaDisabled: { opacity: 0.5 },
    ctaLabel: { fontFamily: fonts.bold, fontSize: 15.5, letterSpacing: -0.2 },
    notNow: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textFaint, textAlign: 'center', marginTop: spacing.md },
    pressed: { opacity: 0.85 },
  });
