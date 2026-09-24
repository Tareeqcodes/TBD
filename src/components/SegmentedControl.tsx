import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';

export interface SegmentOption<T> {
  label: string;
  value: T;
}

interface SegmentedControlProps<T> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Drop the track's own surface/border — for embedding in a bordered card. */
  bare?: boolean;
  /** Optional per-option accessibility label. */
  getA11yLabel?: (option: SegmentOption<T>) => string;
  style?: StyleProp<ViewStyle>;
}

const PAD = spacing.xs;

/**
 * A single-select pill segmented control. The lime indicator slides between
 * options (spring) rather than snapping, so switching Quick/Standard etc. reads
 * as one continuous motion.
 */
export function SegmentedControl<T>({
  options,
  value,
  onChange,
  bare,
  getA11yLabel,
  style,
}: SegmentedControlProps<T>) {
  const styles = useThemedStyles(makeStyles);
  const [trackW, setTrackW] = useState(0);
  const n = options.length;
  const itemW = trackW > 0 ? (trackW - PAD * 2) / n : 0;
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value)
  );

  const tx = useRef(new Animated.Value(index)).current;
  useEffect(() => {
    Animated.spring(tx, {
      toValue: index,
      useNativeDriver: true,
      friction: 9,
      tension: 90,
    }).start();
  }, [index, tx]);

  return (
    <View
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
      style={[bare ? styles.trackBare : styles.track, style]}
    >
      {itemW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            { width: itemW, transform: [{ translateX: Animated.multiply(tx, itemW) }] },
          ]}
        />
      ) : null}
      {options.map((opt, i) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={i}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={getA11yLabel ? getA11yLabel(opt) : opt.label}
            style={styles.item}
          >
            <AppText variant="label" color={active ? colors.onLime : colors.textMuted}>
              {opt.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      padding: PAD,
    },
    trackBare: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      padding: PAD,
    },
    indicator: {
      position: 'absolute',
      left: PAD,
      top: PAD,
      bottom: PAD,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
    },
    item: {
      flex: 1,
      paddingVertical: spacing.sm,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
