import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Stepper, Icon } from '../../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../../constants/languages';
import { useAppStore, type Language } from '../../store/useAppStore';
import { PrimaryPill } from './parts';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'LanguageSelection'>;

const LANG_SUB: Record<Language, string> = {
  en: 'Most scenarios',
  es: 'Latin American & Castilian',
};

let styles: ReturnType<typeof makeStyles>;

// Single-pick per the redesign — the user can add more inside the app. First
// pick becomes the active course.
export function LanguageSelectionScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const setLanguages = useAppStore((s) => s.setLanguages);
  const setActiveLanguage = useAppStore((s) => s.setActiveLanguage);
  const [picked, setPicked] = useState<Language | null>('en');

  const onContinue = () => {
    const lng = picked ?? 'en';
    setLanguages([lng]);
    setActiveLanguage(lng);
    navigation.navigate('EnableMic');
  };

  return (
    <Screen>
      <Stepper step={2} total={5} />
      <View style={styles.body}>
        <AppText style={styles.headline}>
          Which language{'\n'}are you practising?
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          You can add more later.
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
                <AppText style={styles.flag}>{meta.flag}</AppText>
                <View style={styles.optionText}>
                  <AppText variant="heading" style={styles.optionTitle}>
                    {meta.label}
                  </AppText>
                  <AppText variant="caption" color={colors.textFaint} style={styles.optionSub}>
                    {LANG_SUB[lng]}
                  </AppText>
                </View>
                <View style={[styles.dot, on && styles.dotOn]}>
                  {on ? <Icon name="check" size={13} color={colors.onLime} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <PrimaryPill label="Continue" onPress={onContinue} disabled={picked == null} />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1 },
    headline: {
      fontSize: 33,
      lineHeight: 37,
      letterSpacing: -1.1,
      fontWeight: '800' as const,
      marginTop: spacing.xl,
    },
    sub: { marginTop: spacing.sm },
    options: { gap: spacing.sm + 2, marginTop: spacing.xl },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderWidth: 2.5,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: spacing.md,
    },
    optionOn: {
      borderColor: colors.borderStrong,
      ...stickerShadow(colors.borderStrong, 4, 4),
    },
    flag: { fontSize: 26 },
    optionText: { flex: 1 },
    optionTitle: { fontSize: 18 },
    optionSub: { marginTop: 1 },
    dot: {
      width: 26,
      height: 26,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotOn: { backgroundColor: colors.lime },
  });
