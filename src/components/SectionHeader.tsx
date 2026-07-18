import React from 'react';
import { StyleProp, StyleSheet, TextStyle } from 'react-native';
import { colors, spacing, useThemedStyles } from '../theme';
import { AppText } from './Text';

interface SectionHeaderProps {
  children: React.ReactNode;
  /** Tighten the top margin when the header directly follows a screen title. */
  tight?: boolean;
  style?: StyleProp<TextStyle>;
}

/** Consistent uppercase section label used above grouped content. */
export function SectionHeader({ children, tight, style }: SectionHeaderProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <AppText
      variant="overline"
      color={colors.textMuted}
      style={[tight ? styles.tight : styles.root, style]}
    >
      {children}
    </AppText>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    root: {
      marginTop: spacing.xl,
      marginBottom: spacing.sm,
    },
    tight: {
      marginTop: spacing.lg,
      marginBottom: spacing.sm,
    },
  });
