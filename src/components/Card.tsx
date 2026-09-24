import React from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { usePressScale } from '../hooks/usePressScale';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type CardTone = 'surface' | 'lime' | 'coral';

interface CardProps {
  title: string;
  subtitle?: string;
  icon?: IconName; // Feather icon name
  locked?: boolean;
  /** Radio/selection mode: shows a check + accent styling instead of a chevron. */
  selected?: boolean;
  /** Sticker fill: white surface (default), electric lime, or coral. */
  tone?: CardTone;
  /** Optional content rendered below the main row (e.g. a progress bar). */
  footer?: React.ReactNode;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Ritual/destination card used on the Home dashboard; also a selectable option. */
export function Card({
  title,
  subtitle,
  icon,
  locked,
  selected,
  tone = 'surface',
  footer,
  onPress,
  style,
}: CardProps) {
  const styles = useThemedStyles(makeStyles);
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale();
  // Trailing affordance: lock when locked, a filled check when selectable+selected,
  // an empty ring when selectable+unselected, otherwise a navigation chevron.
  const isSelectable = selected !== undefined;
  // Lime/coral tone cards sit on an accent fill, so their text/icons go ink.
  const toned = tone !== 'surface';
  const fg = locked ? colors.lockedText : toned ? colors.onLime : colors.text;
  const fgMuted = locked ? colors.lockedText : toned ? colors.onLime : colors.textMuted;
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
        tone === 'lime' && styles.lime,
        tone === 'coral' && styles.coral,
        locked && styles.locked,
        selected && styles.selected,
        pressStyle,
        style,
      ]}
    >
      <View style={styles.row}>
        {icon ? (
          <View style={[styles.iconTile, toned && styles.iconTileToned, locked && styles.iconTileLocked]}>
            <Icon name={icon} size={20} color={toned ? colors.onLime : locked ? colors.lockedText : colors.accent} />
          </View>
        ) : null}
        <View style={styles.textCol}>
          <AppText variant="heading" color={fg}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="body" color={fgMuted} style={styles.subtitle}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {isSelectable ? (
          <View style={[styles.radio, selected && styles.radioOn]}>
            {selected ? <Icon name="check" size={14} color={colors.onLime} /> : null}
          </View>
        ) : (
          <Icon
            name={locked ? 'lock' : 'chevron-right'}
            size={18}
            color={toned ? colors.onLime : locked ? colors.lockedText : colors.textFaint}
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
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
  },
  lime: {
    backgroundColor: colors.lime,
  },
  coral: {
    backgroundColor: colors.coral,
  },
  locked: {
    backgroundColor: colors.locked,
    borderColor: colors.border,
    boxShadow: 'none',
  },
  selected: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.lime,
  },
  pressed: {
    opacity: 0.9,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: {
    borderColor: colors.borderStrong,
    backgroundColor: colors.lime,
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
    backgroundColor: colors.lime,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconTileToned: {
    backgroundColor: colors.surface,
  },
  iconTileLocked: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.border,
  },
  textCol: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
});
