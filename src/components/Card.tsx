import React from 'react';
import { Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { AppText } from './Text';

interface CardProps {
  title: string;
  subtitle?: string;
  icon?: string; // emoji glyph (no icon dep in the shell)
  locked?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
}

/** Ritual/destination card used on the Home dashboard. */
export function Card({ title, subtitle, icon, locked, onPress, style }: CardProps) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        locked && styles.locked,
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.row}>
        {icon ? (
          <AppText variant="title" style={styles.icon}>
            {icon}
          </AppText>
        ) : null}
        <View style={styles.textCol}>
          <AppText
            variant="heading"
            color={locked ? colors.lockedText : colors.text}
          >
            {title}
          </AppText>
          {subtitle ? (
            <AppText
              variant="caption"
              color={locked ? colors.lockedText : colors.textMuted}
              style={styles.subtitle}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {locked ? (
          <View style={styles.badge}>
            <AppText variant="caption" color={colors.lockedText}>
              Soon
            </AppText>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  locked: {
    backgroundColor: colors.locked,
    borderColor: 'transparent',
  },
  pressed: {
    opacity: 0.85,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    marginRight: spacing.md,
  },
  textCol: {
    flex: 1,
  },
  subtitle: {
    marginTop: spacing.xs,
  },
  badge: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    marginLeft: spacing.sm,
  },
});
