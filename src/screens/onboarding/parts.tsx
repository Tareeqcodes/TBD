import React from 'react';
import { Animated, Pressable, StyleSheet, ViewStyle } from 'react-native';
import { AppText } from '../../components';
import { colors, radius, spacing, useThemeScheme, useThemedStyles } from '../../theme';
import { usePressScale } from '../../hooks/usePressScale';

/**
 * The onboarding primary CTA — an ink pill with lime text (the Studio flow's
 * signature button). In dark mode the pill inverts to cream, so the label uses
 * ink there to stay readable.
 *
 * A plain Pressable wrapped in Animated.View — safer than
 * Animated.createAnimatedComponent(Pressable), which has a known RN issue where
 * `onPress` can silently drop.
 */
export function PrimaryPill({
  label,
  onPress,
  disabled,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const styles = useThemedStyles(makeStyles);
  const scheme = useThemeScheme();
  const { style: press, onPressIn, onPressOut } = usePressScale(0.985);
  const fg = scheme === 'dark' ? colors.onAccent : colors.lime;
  return (
    <Animated.View style={[styles.pillWrap, disabled && styles.disabled, press, style]}>
      <Pressable
        onPress={onPress}
        onPressIn={onPressIn}
        onPressOut={onPressOut}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={10}
        style={styles.pill}
      >
        <AppText variant="heading" color={fg}>
          {label}
        </AppText>
      </Pressable>
    </Animated.View>
  );
}

/** A quiet secondary link ("Not now" / "Skip"). */
export function GhostLink({ label, onPress }: { label: string; onPress: () => void }) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={12}
      style={styles.ghost}
    >
      <AppText variant="label" color={colors.textFaint}>
        {label}
      </AppText>
    </Pressable>
  );
}

// Rebuilt per theme — a module-level StyleSheet would freeze the pill's
// background to the scheme at import time and go invisible after a switch.
const makeStyles = () =>
  StyleSheet.create({
    pillWrap: {
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
    },
    pill: {
      paddingVertical: spacing.md + 2,
      alignItems: 'center',
    },
    disabled: { opacity: 0.45 },
    ghost: {
      alignItems: 'center',
      paddingVertical: spacing.sm,
      marginTop: spacing.sm,
    },
  });
