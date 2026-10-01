import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon } from '../../components';
import { colors, fonts, radius, spacing, useThemedStyles, useThemeScheme } from '../../theme';
import { useAppStore, type Focus } from '../../store/useAppStore';
import { logEvent } from '../../services/analytics';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Focus'>;

// Editorial "Aim." design (4a) — numbered rooms with an underline that draws in
// on select. Multi-select; sits after the payoff so skipping is zero-cost (the
// rep already personalised things). The chosen areas now actually steer cues.
const OPTIONS: { key: Focus; index: string; title: string }[] = [
  { key: 'work', index: '/01', title: 'Boardrooms\n& interviews' },
  { key: 'social', index: '/02', title: 'Dinners\n& new people' },
  { key: 'hard', index: '/03', title: 'The talks\nyou avoid' },
];

// Decorative glow colors are fixed accents (read fine in both themes).
const GLOW_LIME = '#C8F04A';
const GLOW_PEACH = '#FFB8A8';

let styles: ReturnType<typeof makeStyles>;

export function FocusScreen(_props: Props) {
  styles = useThemedStyles(makeStyles);
  const scheme = useThemeScheme();
  // FAB fill is colors.accent (ink in light, cream in dark) — arrow must be the
  // inverse to stay legible; lime in light matches the design, ink in dark.
  const fabFg = scheme === 'dark' ? colors.onAccent : colors.lime;
  const [picked, setPicked] = useState<Focus[]>([]);

  const toggle = (k: Focus) =>
    setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  // Bulletproof finish: call the store directly via getState() so the store
  // subscription can't miss a re-render, and fire analytics separately so a
  // failing analytics call can't prevent the onboarding flip.
  const finish = () => {
    const store = useAppStore.getState();
    try {
      store.setFocus(picked); // now feeds cue personalization (#7)
    } catch {}
    try {
      logEvent('onboarding_completed', { focusCount: picked.length });
    } catch {}
    store.completeOnboarding(); // swaps the Root navigator to the main tabs
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <Glow id="glowLime" color={GLOW_LIME} size={220} style={styles.glowTop} />
      <Glow id="glowPeach" color={GLOW_PEACH} size={200} style={styles.glowBottom} />

      <View style={styles.header}>
        <View style={styles.titleRow}>
          <AppText style={styles.title}>Aim.</AppText>
          <View style={styles.titleDot} />
        </View>
        <AppText style={styles.sub}>Tap the rooms that matter. Ignore the rest.</AppText>
      </View>

      <View style={styles.options}>
        {OPTIONS.map((o) => (
          <FocusItem
            key={o.key}
            index={o.index}
            title={o.title}
            selected={picked.includes(o.key)}
            onPress={() => toggle(o.key)}
          />
        ))}
      </View>

      <View style={styles.footer}>
        <Pressable onPress={finish} accessibilityRole="button" accessibilityLabel="Skip">
          <AppText style={styles.skip}>Read me instead</AppText>
        </Pressable>
        <Pressable
          onPress={finish}
          accessibilityRole="button"
          accessibilityLabel="Start practising"
          style={({ pressed }) => [styles.fab, pressed && styles.pressed]}
        >
          <Icon name="arrow-right" size={22} color={fabFg} />
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function FocusItem({
  index,
  title,
  selected,
  onPress,
}: {
  index: string;
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  const anim = useRef(new Animated.Value(selected ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(anim, {
      toValue: selected ? 1 : 0,
      duration: 250,
      useNativeDriver: true,
    }).start();
  }, [selected, anim]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={title.replace('\n', ' ')}
    >
      <View style={styles.itemRow}>
        <AppText style={styles.itemIndex}>{index}</AppText>
        <AppText style={[styles.itemTitle, { color: selected ? colors.text : colors.textFaint }]}>
          {title}
        </AppText>
      </View>
      <Animated.View style={[styles.itemUnderline, { transform: [{ scaleX: anim }] }]} />
    </Pressable>
  );
}

// Soft radial glow (react-native-svg — RN has no CSS blur). Fixed accent color.
function Glow({
  id,
  color,
  size,
  style,
}: {
  id: string;
  color: string;
  size: number;
  style: object;
}) {
  return (
    <Svg width={size} height={size} style={style} pointerEvents="none">
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={0.45} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width={size} height={size} fill={`url(#${id})`} />
    </Svg>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      overflow: 'hidden',
    },
    glowTop: { position: 'absolute', left: -40, top: 120 },
    glowBottom: { position: 'absolute', right: -60, bottom: 180 },

    header: { paddingTop: spacing.md },
    titleRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
    title: {
      fontFamily: fonts.extrabold,
      fontSize: 80,
      lineHeight: 80,
      letterSpacing: -4,
      color: colors.text,
    },
    titleDot: {
      width: 11,
      height: 11,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      marginBottom: 16,
      boxShadow: `0 0 0 3px ${colors.text}`,
    },
    sub: {
      fontFamily: fonts.regular,
      fontSize: 15,
      lineHeight: 20,
      color: colors.textMuted,
      marginTop: spacing.md,
      maxWidth: 240,
    },

    options: { marginTop: spacing.xl + 8, gap: spacing.lg + 2 },
    itemRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.md },
    itemIndex: {
      fontFamily: fonts.mono,
      fontSize: 11,
      letterSpacing: 2,
      color: colors.textFaint,
      marginBottom: 4,
    },
    itemTitle: {
      fontFamily: fonts.extrabold,
      fontSize: 30,
      lineHeight: 32,
      letterSpacing: -1.2,
      flex: 1,
    },
    itemUnderline: {
      height: 2,
      backgroundColor: colors.text,
      marginTop: spacing.sm + 2,
      transformOrigin: 'left',
    },

    footer: {
      marginTop: 'auto',
      paddingTop: spacing.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    skip: {
      fontFamily: fonts.medium,
      fontSize: 13,
      letterSpacing: -0.2,
      color: colors.textMuted,
      textDecorationLine: 'underline',
    },
    fab: {
      width: 64,
      height: 64,
      borderRadius: radius.pill,
      backgroundColor: colors.accent,
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: `0 0 0 4px ${colors.lime}`,
    },
    pressed: { opacity: 0.85 },
  });
