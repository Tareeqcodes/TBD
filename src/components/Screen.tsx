import React from 'react';
import { ScrollView, StyleSheet, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing, useThemedStyles } from '../theme';

interface ScreenProps {
  children: React.ReactNode;
  /** Center content vertically — good for focus/single-action screens. */
  center?: boolean;
  scroll?: boolean;
  style?: ViewStyle;
}

/** Consistent safe-area background wrapper used by every screen. */
export function Screen({ children, center, scroll, style }: ScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const inner = (
    <View
      style={[
        styles.inner,
        center && styles.center,
        style,
      ]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {inner}
        </ScrollView>
      ) : (
        inner
      )}
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
  },
  inner: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
  },
  center: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});
