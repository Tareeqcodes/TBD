import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen, AppText } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';

// Screen 7. Streak heatmap + historical counts land with the streak logic
// (Build step 7). Shell shows the layout with placeholder cells.
export function ProgressScreen() {
  const streak = useAppStore((s) => s.streak);

  return (
    <Screen scroll>
      <AppText variant="title">Progress</AppText>

      <View style={styles.statsRow}>
        <Stat label="Current streak" value={`${streak.current}`} />
        <Stat label="Longest" value={`${streak.longest}`} />
      </View>

      <AppText variant="label" color={colors.textMuted} style={styles.sectionLabel}>
        LAST 5 WEEKS
      </AppText>
      <View style={styles.heatmap}>
        {Array.from({ length: 35 }).map((_, i) => (
          <View key={i} style={styles.cell} />
        ))}
      </View>
      <AppText variant="caption" color={colors.textFaint} style={styles.note}>
        Heatmap fills in once you start logging reps.
      </AppText>
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="display">{value}</AppText>
      <AppText variant="caption" color={colors.textMuted}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
  },
  sectionLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  heatmap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  cell: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  note: {
    marginTop: spacing.md,
  },
});
