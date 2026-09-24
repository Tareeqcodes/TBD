import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}

/** A selectable/label pill (scenario chips, filters). */
export function Chip({ label, selected, onPress, icon, style }: ChipProps) {
  const styles = useThemedStyles(makeStyles);
  const fg = selected ? colors.onLime : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityState={onPress ? { selected: !!selected } : undefined}
      accessibilityLabel={label}
      style={[styles.chip, selected && styles.chipSelected, style]}
    >
      <View style={styles.row}>
        {icon ? <Icon name={icon} size={14} color={fg} /> : null}
        <AppText variant="label" color={fg}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    chip: {
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    chipSelected: {
      backgroundColor: colors.lime,
      borderColor: colors.borderStrong,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
  });
