import { ActivityIndicator, Animated, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing, stickerShadow, useThemedStyles } from '../theme';
import { usePressScale } from '../hooks/usePressScale';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// primary = ink pill · lime = electric accent · secondary = outlined sticker · ghost = bare
type Variant = 'primary' | 'secondary' | 'ghost' | 'lime';

interface ButtonProps {
  label: string;
  onPress?: () => void;
  variant?: Variant;
  disabled?: boolean;
  /** Shows a spinner in place of the icon and blocks presses. */
  loading?: boolean;
  icon?: IconName;
  style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  icon,
  style,
}: ButtonProps) {
  const styles = useThemedStyles(makeStyles);
  const { style: pressStyle, onPressIn, onPressOut } = usePressScale();
  const fg =
    variant === 'primary' ? colors.onAccent : variant === 'lime' ? colors.onLime : colors.text;
  const blocked = disabled || loading;
  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!blocked, busy: !!loading }}
      style={[
        styles.base,
        variant === 'primary' && styles.primary,
        variant === 'lime' && styles.lime,
        variant === 'secondary' && styles.secondary,
        variant === 'ghost' && styles.ghost,
        blocked && styles.disabled,
        pressStyle,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={fg} />
        ) : icon ? (
          <Icon name={icon} size={18} color={fg} />
        ) : null}
        <AppText variant="label" color={fg}>
          {label}
        </AppText>
      </View>
    </AnimatedPressable>
  );
}

const makeStyles = () => StyleSheet.create({
  base: {
    minHeight: 56,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  primary: {
    backgroundColor: colors.accent,
    ...shadows.lift,
  },
  lime: {
    backgroundColor: colors.lime,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
  },
  ghost: {
    backgroundColor: 'transparent',
  },
  pressed: {
    opacity: 0.85,
  },
  disabled: {
    opacity: 0.4,
    boxShadow: 'none',
    shadowOpacity: 0,
    elevation: 0,
  },
});
