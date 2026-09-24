import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Icon } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { useAppStore, type Focus } from '../../store/useAppStore';
import { logEvent } from '../../services/analytics';
import { PrimaryPill, GhostLink } from './parts';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Focus'>;

// Multi-select, per the redesign. Sits AFTER the result — deliberately outside
// the 5-dot bar, so the flow reads as finished before it appears. Skip is
// zero-cost because the rep already personalised things.
const OPTIONS: { key: Focus; icon: string; title: string }[] = [
  { key: 'work', icon: '💼', title: 'Work & interviews' },
  { key: 'social', icon: '☕', title: 'Small talk & friends' },
  { key: 'hard', icon: '🎯', title: 'Difficult conversations' },
];

let styles: ReturnType<typeof makeStyles>;

export function FocusScreen(_props: Props) {
  styles = useThemedStyles(makeStyles);
  const [picked, setPicked] = useState<Focus[]>([]);

  const toggle = (k: Focus) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  // Bulletproof finish: call the store directly via getState() so the store
  // subscription can't miss a re-render, and fire analytics separately so a
  // failing analytics call can't prevent the onboarding flip.
  const finish = () => {
    const store = useAppStore.getState();
    try {
      store.setFocus(picked);
    } catch {}
    try {
      logEvent('onboarding_completed', { focusCount: picked.length });
    } catch {}
    store.completeOnboarding(); // swaps the Root navigator to the main tabs
  };

  return (
    <Screen>
      {/* No stepper — deliberately outside the 5-dot bar. */}
      <View style={styles.body}>
        <AppText style={styles.headline}>
          Where should we{'\n'}aim your cues?
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          Now that you've heard one, this actually means something. Pick any or skip and we'll
          read it from how you speak.
        </AppText>

        <View style={styles.options}>
          {OPTIONS.map((o) => {
            const on = picked.includes(o.key);
            return (
              <Pressable
                key={o.key}
                onPress={() => toggle(o.key)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={o.title}
                style={[styles.option, on && styles.optionOn]}
              >
                <AppText style={styles.optionIcon}>{o.icon}</AppText>
                <AppText style={styles.optionTitle}>{o.title}</AppText>
                <View style={[styles.dot, on && styles.dotOn]}>
                  {on ? <Icon name="check" size={12} color={colors.onLime} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <PrimaryPill label="Start practising" onPress={finish} />
      <GhostLink label="Skip" onPress={finish} />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1, paddingTop: spacing.md },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 33,
      lineHeight: 37,
      letterSpacing: -1.1,
    },
    sub: { marginTop: spacing.sm, lineHeight: 22 },
    options: { gap: spacing.sm + 1, marginTop: spacing.lg + 2 },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md - 2,
      backgroundColor: colors.surface,
      borderWidth: 2.5,
      borderColor: colors.border,
      borderRadius: 18,
      padding: spacing.md - 1,
    },
    optionOn: {
      borderColor: colors.borderStrong,
      ...stickerShadow(colors.borderStrong, 4, 4),
    },
    optionIcon: { fontSize: 20 },
    optionTitle: { flex: 1, fontSize: 16, letterSpacing: -0.2, fontFamily: fonts.bold },
    dot: {
      width: 24,
      height: 24,
      borderRadius: radius.pill,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotOn: { backgroundColor: colors.lime },
  });
