import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

interface CardProps {
  title: string;
  subtitle?: string;
  icon?: IconName; // Feather icon name
  locked?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Ritual/destination card used on the Home dashboard. */
export function Card({ title, subtitle, icon, locked, onPress, style }: CardProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityHint={locked ? 'Locked' : undefined}
      accessibilityState={{ disabled: !onPress }}
      style={({ pressed }) => [
        styles.card,
        locked && styles.locked,
        pressed && styles.pressed,
        style,
      ]}
    >
      <View style={styles.row}>
        {icon ? (
          <View style={[styles.iconTile, locked && styles.iconTileLocked]}>
            <Icon name={icon} size={20} color={locked ? colors.lockedText : colors.accent} />
          </View>
        ) : null}
        <View style={styles.textCol}>
          <AppText variant="heading" color={locked ? colors.lockedText : colors.text}>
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
        <Icon
          name={locked ? 'lock' : 'chevron-right'}
          size={18}
          color={locked ? colors.lockedText : colors.textFaint}
        />
      </View>
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadows.sm,
  },
  locked: {
    backgroundColor: colors.locked,
    borderColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  pressed: {
    opacity: 0.9,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileLocked: {
    backgroundColor: colors.surfaceAlt,
  },
  textCol: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
});
