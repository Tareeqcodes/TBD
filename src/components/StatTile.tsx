import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { AppText } from './Text';

type Size = 'sm' | 'md' | 'lg';
const VALUE_VARIANT: Record<Size, 'heading' | 'title' | 'display'> = {
  sm: 'heading',
  md: 'title',
  lg: 'display',
};

interface StatTileProps {
  label: string;
  value: string;
  valueColor?: string;
  /** Optional caption under the value (e.g. "wpm", "best 0.9s"). */
  sub?: string;
  size?: Size;
  /** Render the value in mono — for measurements (streak, reflex, XP…). */
  mono?: boolean;
  /** Label above or below the value. Defaults to below. */
  labelPosition?: 'top' | 'bottom';
  style?: StyleProp<ViewStyle>;
}

/**
 * A single surfaced metric tile (value + label). Replaces the four bespoke
 * "Stat" tiles that were hand-built across Progress / Result / Summary /
 * BeforeAfter so they stay visually identical.
 */
export function StatTile({
  label,
  value,
  valueColor = colors.text,
  sub,
  size = 'md',
  mono,
  labelPosition = 'bottom',
  style,
}: StatTileProps) {
  const styles = useThemedStyles(makeStyles);
  const labelEl = (
    <AppText variant="caption" color={colors.textMuted}>
      {label}
    </AppText>
  );
  return (
    <View style={[styles.tile, style]}>
      {labelPosition === 'top' ? labelEl : null}
      <AppText variant={VALUE_VARIANT[size]} color={valueColor} mono={mono}>
        {value}
      </AppText>
      {labelPosition === 'bottom' ? labelEl : null}
      {sub ? (
        <AppText variant="caption" color={colors.textFaint}>
          {sub}
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    tile: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.md,
      gap: spacing.xs,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      ...stickerShadow(colors.borderStrong),
    },
  });
