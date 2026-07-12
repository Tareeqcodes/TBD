import React, { forwardRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from './Text';
import { lightColors, fonts, spacing } from '../theme';
import { APP_NAME, APP_TAGLINE } from '../constants/brand';

export interface ShareCardProps {
  /** Top eyebrow line, e.g. "NEW PERSONAL BEST". */
  eyebrow: string;
  /** The big hero value, e.g. "0.9s" or "87". */
  value: string;
  /** Small unit/label under the value, e.g. "reflex" or "fluency score". */
  unit: string;
  /** A line of context, e.g. "5-day streak 🔥". */
  caption: string;
}

// A purpose-built 9:16 share template (rendered off-screen, captured to an
// image). Bold and legible at a glance on a feed — NOT a screenshot of the UI.
export const ShareCard = forwardRef<View, ShareCardProps>(function ShareCard(
  { eyebrow, value, unit, caption },
  ref
) {
  return (
    <View ref={ref} collapsable={false} style={styles.card}>
      <View style={styles.header}>
        <View style={styles.dot} />
        <AppText style={styles.wordmark}>{APP_NAME}</AppText>
      </View>

      <View style={styles.body}>
        <AppText style={styles.eyebrow}>{eyebrow.toUpperCase()}</AppText>
        <AppText style={styles.value}>{value}</AppText>
        <AppText style={styles.unit}>{unit}</AppText>
        <AppText style={styles.caption}>{caption}</AppText>
      </View>

      <AppText style={styles.footer}>
        {APP_TAGLINE} · {APP_NAME}
      </AppText>
    </View>
  );
});

// Rendered at 9:16 (360×640 dp), captured upscaled to 1080×1920.
const styles = StyleSheet.create({
  card: {
    width: 360,
    height: 640,
    backgroundColor: lightColors.accent,
    padding: spacing.xl,
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 6,
    backgroundColor: lightColors.onAccent,
  },
  wordmark: {
    color: lightColors.onAccent,
    fontSize: 22,
    fontFamily: fonts.bold,
    letterSpacing: 0.5,
  },
  body: {
    flex: 1,
    justifyContent: 'center',
  },
  eyebrow: {
    color: lightColors.accentSoft,
    fontSize: 16,
    fontFamily: fonts.semibold,
    letterSpacing: 1.5,
    marginBottom: spacing.sm,
  },
  value: {
    color: lightColors.onAccent,
    fontSize: 96,
    fontFamily: fonts.extrabold,
    letterSpacing: -2,
  },
  unit: {
    color: lightColors.onAccent,
    fontSize: 22,
    fontFamily: fonts.medium,
    marginTop: spacing.xs,
  },
  caption: {
    color: lightColors.onAccent,
    fontSize: 24,
    fontFamily: fonts.semibold,
    marginTop: spacing.xl,
  },
  footer: {
    color: lightColors.accentSoft,
    fontSize: 15,
    fontFamily: fonts.medium,
  },
});
