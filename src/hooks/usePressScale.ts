import { useRef } from 'react';
import { Animated } from 'react-native';

/**
 * Subtle tactile press feedback: scales a Pressable down on press-in and springs
 * back on release. Transform-only + native-driven, so it never reflows layout.
 * Returns an Animated value plus the two press handlers to spread onto the
 * (Animated) Pressable.
 */
export function usePressScale(scaleTo = 0.97) {
  const scale = useRef(new Animated.Value(1)).current;
  const onPressIn = () => {
    Animated.spring(scale, {
      toValue: scaleTo,
      useNativeDriver: true,
      speed: 50,
      bounciness: 0,
    }).start();
  };
  const onPressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: true,
      speed: 40,
      bounciness: 6,
    }).start();
  };
  return { scale, onPressIn, onPressOut };
}
