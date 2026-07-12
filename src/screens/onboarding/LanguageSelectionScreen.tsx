import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Icon } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { LANGUAGE_META, LANGUAGE_ORDER } from '../../constants/languages';
import { useAppStore, type Language } from '../../store/useAppStore';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'LanguageSelection'>;

// Pick which language(s) to sound natural in. Multi-select; the first becomes
// the active course. The app's chrome stays English regardless.
let styles: ReturnType<typeof makeStyles>;

export function LanguageSelectionScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const setLanguages = useAppStore((s) => s.setLanguages);
  const setActiveLanguage = useAppStore((s) => s.setActiveLanguage);
  const [selected, setSelected] = useState<Language[]>(['en']);

  const toggle = (lng: Language) => {
    setSelected((prev) =>
      prev.includes(lng) ? prev.filter((l) => l !== lng) : [...prev, lng]
    );
  };

  const onContinue = () => {
    // Preserve canonical order so the first enabled language is the active one.
    const ordered = LANGUAGE_ORDER.filter((l) => selected.includes(l));
    setLanguages(ordered);
    setActiveLanguage(ordered[0] ?? 'en');
    navigation.navigate('EnableMic');
  };

  return (
    <Screen>
      <View style={styles.body}>
        <View style={styles.segments}>
          <View style={[styles.seg, styles.segActive]} />
          <View style={[styles.seg, styles.segActive]} />
          <View style={styles.seg} />
        </View>

        <AppText variant="title" style={styles.headline}>
          Which language do you want to sound natural in?
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          Pick one or more. You can switch anytime  each language keeps its own
          progress.
        </AppText>

        <View style={styles.options}>
          {LANGUAGE_ORDER.map((lng) => {
            const meta = LANGUAGE_META[lng];
            const on = selected.includes(lng);
            return (
              <Pressable
                key={lng}
                onPress={() => toggle(lng)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={meta.label}
                style={[styles.option, on && styles.optionOn]}
              >
                <AppText variant="display" style={styles.flag}>
                  {meta.flag}
                </AppText>
                <View style={styles.optionText}>
                  <AppText variant="heading">{meta.label}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {meta.native}
                  </AppText>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Icon name="check" size={16} color={colors.onAccent} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={styles.footer}>
        <Button
          label="Continue"
          onPress={onContinue}
          disabled={selected.length === 0}
        />
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  body: { flex: 1, justifyContent: 'center' },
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
  segActive: { width: 34, backgroundColor: colors.accent },
  headline: { marginBottom: spacing.sm },
  sub: { lineHeight: 24, marginBottom: spacing.xl },
  options: { gap: spacing.md },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  optionOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  flag: { fontSize: 34 },
  optionText: { flex: 1 },
  check: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  footer: { gap: spacing.xs },
});
