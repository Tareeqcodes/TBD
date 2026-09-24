import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius } from '../theme';

interface WaveBarsProps {
  /** Number of bars. */
  count?: number;
  /** Bar + fill color (defaults to lime). */
  color?: string;
  /** Per-bar colors, cycled across the row (overrides `color` when set). */
  palette?: string[];
  /** Row height in px. */
  height?: number;
  /** Bar width in px. */
  barWidth?: number;
  /** Gap between bars in px. */
  gap?: number;
  /** Pause the animation (bars rest low) — e.g. before recording starts. */
  paused?: boolean;
  style?: StyleProp<ViewStyle>;
}

// Deterministic-ish per-bar timing so the row shimmers like a real level meter
// without depending on live metering (mirrors the design's staggered `wv` keyframe).
const durationFor = (i: number) => 600 + ((i * 137) % 520); // 600–1120ms
const delayFor = (i: number) => (i * 90) % 420;

/**
 * A looping waveform of vertical bars (the drill "listening" instrument). Uses
 * the native driver (scaleY) so it stays smooth while the mic + analysis run.
 */
export function WaveBars({
  count = 13,
  color = colors.lime,
  palette,
  height = 88,
  barWidth = 6,
  gap = 5,
  paused = false,
  style,
}: WaveBarsProps) {
  // One Animated.Value per bar, created once.
  const values = useMemo(
    () => Array.from({ length: count }, () => new Animated.Value(0.2)),
    [count]
  );
  const loopsRef = useRef<Animated.CompositeAnimation[]>([]);

  useEffect(() => {
    if (paused) {
      loopsRef.current.forEach((l) => l.stop());
      values.forEach((v) => v.setValue(0.18));
      return;
    }
    loopsRef.current = values.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delayFor(i)),
          Animated.timing(v, {
            toValue: 1,
            duration: durationFor(i) / 2,
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0.18,
            duration: durationFor(i) / 2,
            useNativeDriver: true,
          }),
        ])
      )
    );
    loopsRef.current.forEach((l) => l.start());
    return () => loopsRef.current.forEach((l) => l.stop());
  }, [values, paused]);

  return (
    <View style={[styles.row, { height, gap }, style]}>
      {values.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: barWidth,
            height: '100%',
            borderRadius: radius.pill,
            backgroundColor: palette && palette.length ? palette[i % palette.length] : color,
            transform: [{ scaleY: v }],
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
});
