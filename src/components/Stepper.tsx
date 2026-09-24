import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, useThemedStyles } from '../theme';

interface StepperProps {
  /** 1-based current step. */
  step: number;
  total: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Accurate onboarding progress: completed + current steps fill with the accent
 * (current is widened); upcoming steps stay soft. Replaces the hardcoded
 * 3-segment bar that mis-reported a 7-step flow.
 */
export function Stepper({ step, total, style }: StepperProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View
      style={[styles.row, style]}
      accessibilityRole="progressbar"
      accessibilityValue={{ now: step, min: 1, max: total }}
      accessibilityLabel={`Step ${step} of ${total}`}
    >
      {Array.from({ length: total }).map((_, i) => {
        const current = i === step - 1;
        const done = i < step - 1;
        return (
          <View
            key={i}
            style={[styles.seg, (done || current) && styles.segActive, current && styles.segCurrent]}
          />
        );
      })}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.xs + 1,
      marginTop: spacing.xs,
    },
    seg: {
      width: 14,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.surfaceAlt,
    },
    segActive: {
      backgroundColor: colors.text,
    },
    segCurrent: {
      width: 34,
    },
  });
