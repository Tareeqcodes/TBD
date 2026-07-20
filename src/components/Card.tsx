import React from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing, useThemedStyles } from '../theme';
import { usePressScale } from '../hooks/usePressScale';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface CardProps {
  title: string;
  subtitle?: string;
  icon?: IconName; // Feather icon name
  locked?: boolean;
  /** Radio/selection mode: shows a check + accent styling instead of a chevron. */
  selected?: boolean;
  /** Optional content rendered below the main row (e.g. a progress bar). */
  footer?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Ritual/destination card used on the Home dashboard; also a selectable option. */
export function Card({ title, subtitle, icon, locked, selected, footer, onPress, style }: CardProps) {
  const styles = useThemedStyles(makeStyles);
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale();
  // Trailing affordance: lock when locked, a filled check when selectable+selected,
  // an empty ring when selectable+unselected, otherwise a navigation chevron.
  const isSelectable = selected !== undefined;
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={!onPress}
      accessibilityRole={isSelectable ? 'radio' : 'button'}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityHint={locked ? 'Locked' : undefined}
      accessibilityState={{ disabled: !onPress, selected: selected }}
      style={[
        styles.card,
        locked && styles.locked,
        selected && styles.selected,
        pressStyle,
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
              variant="body"
              color={locked ? colors.lockedText : colors.textMuted}
              style={styles.subtitle}
            >
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {isSelectable ? (
          <View style={[styles.radio, selected && styles.radioOn]}>
            {selected ? <Icon name="check" size={14} color={colors.onAccent} /> : null}
          </View>
        ) : (
          <Icon
            name={locked ? 'lock' : 'chevron-right'}
            size={18}
            color={locked ? colors.lockedText : colors.textFaint}
          />
        )}
      </View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </AnimatedPressable>
  );
}

const makeStyles = () => StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    padding: spacing.md,
    ...shadows.card,
  },
  locked: {
    backgroundColor: colors.locked,
    shadowOpacity: 0,
    elevation: 0,
  },
  selected: {
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: colors.surface,
  },
  pressed: {
    opacity: 0.9,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.accent,
    backgroundColor: colors.accent,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  footer: {
    marginTop: spacing.md,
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
