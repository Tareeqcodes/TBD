import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { fetchCurveballs } from '../../services/dailyPrompts';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'EveningReview'>;

// Reactive "curveball" practice: Claude throws conversational challenges and you
// respond fast out loud, then get naturalness feedback (reuses the drill loop).
let styles: ReturnType<typeof makeStyles>;

export function EveningReviewScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(false);

  const start = async () => {
    setLoading(true);
    const curveballs = await fetchCurveballs(5);
    setLoading(false);
    navigation.replace('DrillSession', {
      mode: 'speed_round',
      sessionLength: 'standard',
      customPrompts: curveballs,
    });
  };

  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="display" center>
          🌙
        </AppText>
        <AppText variant="title" center>
          Evening Review
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          Someone throws you a curveball — a disagreement, a topic change, a tricky
          question — and you respond on the spot. Trains thinking on your feet and
          keeping it natural under pressure.
        </AppText>
        <View style={styles.example}>
          <AppText variant="caption" color={colors.textMuted}>
            FOR EXAMPLE
          </AppText>
          <AppText variant="body" style={styles.exampleText}>
            "Your boss says: 'I don't think you're ready for this.' — respond."
          </AppText>
        </View>
      </View>

      <View style={styles.footer}>
        <Button
          label={loading ? 'Lining them up…' : '▶  Start practice'}
          onPress={start}
          disabled={loading}
        />
        {loading ? <ActivityIndicator color={colors.accent} style={styles.spinner} /> : null}
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  sub: {
    maxWidth: 320,
    alignSelf: 'center',
    lineHeight: 22,
  },
  example: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  exampleText: {
    lineHeight: 22,
  },
  footer: {
    alignSelf: 'stretch',
    gap: spacing.sm,
  },
  spinner: {
    marginTop: spacing.sm,
  },
});
