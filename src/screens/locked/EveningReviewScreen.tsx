import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Icon } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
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
        <View style={styles.badge}>
          <AppText variant="display">🌙</AppText>
        </View>
        <AppText variant="title" center>
          Evening Review
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          Someone throws you a curveball — a disagreement, a sudden topic change, a tricky
          question — and you answer on the spot. It trains thinking on your feet and staying
          natural under pressure.
        </AppText>

        <View style={styles.example}>
          <AppText variant="overline" color={colors.textMuted}>
            A CURVEBALL LOOKS LIKE
          </AppText>
          <AppText variant="body" style={styles.exampleText}>
            "Your boss says: 'I don't think you're ready for this.' — respond."
          </AppText>
        </View>

        <View style={styles.metaRow}>
          <Icon name="zap" size={13} color={colors.textFaint} />
          <AppText variant="caption" color={colors.textFaint}>
            5 curveballs · ~20s each · spoken feedback after
          </AppText>
        </View>
      </View>

      <View style={styles.footer}>
        <Button
          label={loading ? 'Lining them up…' : 'Start practice'}
          icon={loading ? undefined : 'play'}
          loading={loading}
          onPress={start}
        />
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    body: {
      flex: 1,
      justifyContent: 'center',
      gap: spacing.md,
    },
    badge: {
      alignSelf: 'center',
      width: 88,
      height: 88,
      borderRadius: radius.card,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xs,
    },
    sub: {
      maxWidth: 340,
      alignSelf: 'center',
      lineHeight: 22,
    },
    example: {
      backgroundColor: colors.surface,
      ...shadows.card,
      borderRadius: radius.card,
      borderLeftWidth: 3,
      borderLeftColor: colors.accent,
      padding: spacing.lg,
      marginTop: spacing.md,
      gap: spacing.xs,
    },
    exampleText: {
      lineHeight: 22,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.xs,
      marginTop: spacing.xs,
    },
    footer: {
      alignSelf: 'stretch',
      gap: spacing.sm,
    },
  });
