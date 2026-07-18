import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';

export interface SegmentOption<T> {
  label: string;
  value: T;
}

interface SegmentedControlProps<T> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Drop the track's own surface/border — for embedding in a bordered card. */
  bare?: boolean;
  /** Optional per-option accessibility label. */
  getA11yLabel?: (option: SegmentOption<T>) => string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A single-select pill segmented control. Consolidates the identical inline
 * segmented rows previously duplicated in Settings and ModePicker.
 */
export function SegmentedControl<T>({
  options,
  value,
  onChange,
  bare,
  getA11yLabel,
  style,
}: SegmentedControlProps<T>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[bare ? styles.trackBare : styles.track, style]}>
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={i}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={getA11yLabel ? getA11yLabel(opt) : opt.label}
            style={[styles.item, active && styles.itemActive]}
          >
            <AppText variant="label" color={active ? colors.onAccent : colors.textMuted}>
              {opt.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.xs,
      gap: spacing.xs,
    },
    trackBare: {
      flexDirection: 'row',
      padding: spacing.xs,
      gap: spacing.xs,
    },
    item: {
      flex: 1,
      paddingVertical: spacing.sm,
      borderRadius: radius.sm,
      alignItems: 'center',
    },
    itemActive: {
      backgroundColor: colors.accent,
    },
  });
