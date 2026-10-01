import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Icon, Stepper } from '../../components';
import { colors, fonts, radius, spacing, useThemedStyles, useThemeScheme } from '../../theme';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../../constants/languages';
import { useAppStore, type Language } from '../../store/useAppStore';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'LanguageSelection'>;

// A one-word greeting in each language — the "sweetness" taste (design 4a).
const GREETING: Record<Language, string> = { en: 'Hello.', es: 'Hola.' };
// The selected card is always lime, so its inner bits use FIXED colors (not
// theme tokens that flip in dark): muted ink meta, ink dot, paper checkmark.
const INK_MUTED = 'rgba(23,21,18,0.6)';
const INK = '#171512';
const PAPER = '#FDFBF4';

let styles: ReturnType<typeof makeStyles>;

// Single-pick per the redesign — the user can add more inside the app. First
// pick becomes the active course.
export function LanguageSelectionScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const scheme = useThemeScheme();
  // The action pill is ink+lime in light (exact design); in dark the pill fill
  // inverts to cream (colors.accent), so its content must be ink to stay legible.
  const actionFg = scheme === 'dark' ? colors.onAccent : colors.lime;
  const setLanguages = useAppStore((s) => s.setLanguages);
  const setActiveLanguage = useAppStore((s) => s.setActiveLanguage);
  const [picked, setPicked] = useState<Language>('en');

  const onContinue = () => {
    setLanguages([picked]);
    setActiveLanguage(picked);
    navigation.navigate('EnableMic');
  };

  return (
    <Screen>
      <Stepper step={2} total={5} />
      <View style={styles.body}>
        <AppText style={styles.headline}>
          Which one{'\n'}are you after?
        </AppText>

        <View style={styles.options}>
          {LANGUAGE_ORDER.map((lng) => {
            const meta = LANGUAGE_META[lng];
            const on = picked === lng;
            return (
              <Pressable
                key={lng}
                onPress={() => setPicked(lng)}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={meta.label}
                style={[styles.option, on && styles.optionOn]}
              >
                <AppText style={[styles.code, { color: on ? colors.onLime : colors.text }]}>
                  {meta.short}
                </AppText>
                <View style={styles.optionText}>
                  <AppText style={[styles.optionTitle, { color: on ? colors.onLime : colors.text }]}>
                    {meta.label}
                  </AppText>
                  <AppText style={[styles.optionMeta, { color: on ? INK_MUTED : colors.textFaint }]}>
                    {GREETING[lng]}
                  </AppText>
                </View>
                <View style={[styles.dot, on ? styles.dotOn : styles.dotOff]}>
                  {on ? <Icon name="check" size={12} color={PAPER} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.footer}>
          <AppText style={styles.soon}>More coming soon</AppText>
          <Pressable
            onPress={onContinue}
            accessibilityRole="button"
            accessibilityLabel="Continue"
            style={({ pressed }) => [styles.continueBtn, pressed && styles.pressed]}
          >
            <AppText style={[styles.continueLabel, { color: actionFg }]}>Continue</AppText>
            <Icon name="arrow-right" size={15} color={actionFg} />
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1, paddingTop: spacing.md },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 32,
      lineHeight: 36,
      letterSpacing: -1.2,
      color: colors.text,
      marginTop: spacing.sm + 2,
    },
    options: { marginTop: spacing.xl + 4, gap: spacing.sm + 2 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md + 2,
    },
    optionOn: { backgroundColor: colors.lime },
    code: { fontFamily: fonts.extrabold, fontSize: 22, letterSpacing: -0.6, width: 34 },
    optionText: { flex: 1, minWidth: 0 },
    optionTitle: { fontFamily: fonts.bold, fontSize: 15, letterSpacing: -0.2 },
    optionMeta: { fontFamily: fonts.medium, fontSize: 12, marginTop: 1 },
    dot: {
      width: 20,
      height: 20,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotOn: { backgroundColor: INK },
    dotOff: { borderWidth: 2, borderColor: colors.border },

    footer: {
      marginTop: 'auto',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    soon: { fontFamily: fonts.medium, fontSize: 12, color: colors.textFaint },
    continueBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingVertical: spacing.sm + 4,
      paddingHorizontal: spacing.lg,
    },
    continueLabel: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: -0.2 },
    pressed: { opacity: 0.85 },
  });
