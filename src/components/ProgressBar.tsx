import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, useThemedStyles } from '../theme';

interface ProgressBarProps {
  /** 0..1 (clamped). */
  progress: number;
  height?: number;
  trackColor?: string;
  fillColor?: string;
  style?: StyleProp<ViewStyle>;
}

/** A themed horizontal progress/meter bar (XP strip, drill progress, steppers). */
export function ProgressBar({ progress, height = 6, trackColor, fillColor, style }: ProgressBarProps) {
  const styles = useThemedStyles(makeStyles);
  const pct = Math.max(0, Math.min(1, progress)) * 100;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ now: Math.round(pct), min: 0, max: 100 }}
      style={[styles.track, { height, backgroundColor: trackColor ?? colors.surfaceAlt }, style]}
    >
      <View style={[styles.fill, { width: `${pct}%`, backgroundColor: fillColor ?? colors.amber }]} />
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    track: {
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: radius.pill,
    },
  });
