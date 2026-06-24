import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Screen, AppText } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';

const WEEKS = 5;
const DAYS = WEEKS * 7;

function lastNDays(n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

// Streak stats + a real practice heatmap built from the persisted activeDays.
export function ProgressScreen() {
  const streak = useAppStore((s) => s.streak);
  const activeDays = useAppStore((s) => s.activeDays);

  const { days, activeSet, today, practiced } = useMemo(() => {
    const set = new Set(activeDays);
    const d = lastNDays(DAYS);
    return {
      days: d,
      activeSet: set,
      today: new Date().toISOString().slice(0, 10),
      practiced: d.filter((x) => set.has(x)).length,
    };
  }, [activeDays]);

  return (
    <Screen scroll>
      <AppText variant="title">Progress</AppText>

      <View style={styles.statsRow}>
        <Stat label="Current streak" value={`${streak.current}`} />
        <Stat label="Longest" value={`${streak.longest}`} />
      </View>

      <AppText variant="label" color={colors.textMuted} style={styles.sectionLabel}>
        LAST {WEEKS} WEEKS
      </AppText>
      <View style={styles.heatmap}>
        {days.map((date) => {
          const active = activeSet.has(date);
          const isToday = date === today;
          return (
            <View
              key={date}
              style={[
                styles.cell,
                active ? styles.cellActive : styles.cellEmpty,
                isToday && styles.cellToday,
              ]}
            />
          );
        })}
      </View>
      <AppText variant="caption" color={colors.textFaint} style={styles.note}>
        {practiced > 0
          ? `Practiced ${practiced} of the last ${DAYS} days. Keep the chain going.`
          : 'Finish a session to light up today.'}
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
    borderWidth: StyleSheet.hairlineWidth,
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
    gap: 6,
  },
  cell: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
  },
  cellEmpty: {
    backgroundColor: colors.surfaceAlt,
  },
  cellActive: {
    backgroundColor: colors.accent,
  },
  cellToday: {
    borderWidth: 2,
    borderColor: colors.accent,
  },
  note: {
    marginTop: spacing.md,
  },
});
