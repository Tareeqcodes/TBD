import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText } from '../../components';
import { colors, radius, spacing } from '../../theme';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EveningReview'>;

// Section 5c. Real-time AI roleplay (full-duplex audio, fast turn-taking) is a
// heavy lift, explicitly out of scope until the core loop is validated. Entry
// point built; functionality is "Coming Soon".
export function EveningReviewScreen(_props: Props) {
  return (
    <Screen center>
      <View style={styles.body}>
        <AppText variant="display" center>
          🌙
        </AppText>
        <AppText variant="title" center>
          Evening Review
        </AppText>
        <AppText variant="body" color={colors.textMuted} center>
          An AI partner that talks fast, switches topics, and lets you practice
          interrupting and smoothly changing the subject.
        </AppText>
        <View style={styles.badge}>
          <AppText variant="label" color={colors.lockedText}>
            🔒 Coming soon
          </AppText>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
  },
  badge: {
    marginTop: spacing.md,
    backgroundColor: colors.locked,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
});
