import { useRef } from 'react';
import { Animated, Easing } from 'react-native';

/**
 * Consistent tactile press feedback: scale(0.98) + opacity 0.9 over 120ms with
 * an ease-out curve, springing back on release. Transform/opacity only +
 * native-driven, so it never reflows layout. Spread `style` onto the (Animated)
 * Pressable and wire the two handlers.
 */
export function usePressScale(scaleTo = 0.98) {
  const v = useRef(new Animated.Value(0)).current; // 0 = released, 1 = pressed

  const animate = (to: number) =>
    Animated.timing(v, {
      toValue: to,
      duration: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();

  const style = {
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, scaleTo] }) }],
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.9] }),
  };

  return { style, onPressIn: () => animate(1), onPressOut: () => animate(0) };
}
