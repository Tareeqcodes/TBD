import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { AppText } from './Text';

interface TagProps {
  label: string;
  color?: string;
  background?: string;
}

/** Small uppercase pill, matching the mockup's section tags. */
export function Tag({ label, color = colors.accent, background = colors.accentSoft }: TagProps) {
  return (
    <View style={[styles.tag, { backgroundColor: background }]}>
      <AppText variant="caption" color={color} style={styles.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    alignSelf: 'flex-start',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs + 1,
  },
  text: {
    fontWeight: '600',
    letterSpacing: 0.5,
  },
});
