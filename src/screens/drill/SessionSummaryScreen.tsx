import React, { useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { formatReflex } from '../../lib/metrics';
import { useAppStore } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

// End-of-session roll-up. Applies the daily streak once, then shows the
// session's reps, average Fluency Score, fastest reflex, and the live streak.
export function SessionSummaryScreen({ route, navigation }: Props) {
  const { repsCompleted } = route.params;

  // Read the session buffer + apply the streak exactly once.
  const registeredRef = useRef(false);
  const summary = useMemo(() => {
    const store = useAppStore.getState();
    const scores = store.sessionScores;
    const reflexes = store.sessionReflexes;
    const avgScore = scores.length
      ? Math.round(scores.reduce((s, n) => s + n, 0) / scores.length)
      : null;
    const bestReflex = reflexes.length ? Math.min(...reflexes) : null;
    if (!registeredRef.current) {
      registeredRef.current = true;
      store.registerSessionCompleted();
    }
    return { avgScore, bestReflex };
  }, []);

  const streak = useAppStore((s) => s.streak);

  return (
    <Screen>
      <View style={styles.hero}>
        <AppText variant="display" center>
          ✓
        </AppText>
        <AppText variant="title" center>
          Session done
        </AppText>
        <AppText variant="body" color={colors.textMuted} center>
          {`${repsCompleted} ${repsCompleted === 1 ? 'rep' : 'reps'} in the bank.`}
        </AppText>
      </View>

      <View style={styles.streakBanner}>
        <AppText variant="heading" color={colors.accent}>
          🔥 {streak.current} day{streak.current === 1 ? '' : 's'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          {streak.current === streak.longest
            ? 'Your best streak yet'
            : `Longest ${streak.longest}`}
        </AppText>
      </View>

      <View style={styles.tiles}>
        <Stat
          icon="⚡"
          label="Fastest reflex"
          value={formatReflex(summary.bestReflex)}
        />
        <Stat
          icon="🎯"
          label="Avg fluency"
          value={summary.avgScore != null ? `${summary.avgScore}` : '—'}
        />
      </View>

      <View style={styles.footer}>
        <Button label="Back to dashboard" onPress={() => navigation.popToTop()} />
      </View>
    </Screen>
  );
}

function Stat({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <View style={styles.tile}>
      <Tag label={`${icon} ${label.toUpperCase()}`} />
      <AppText variant="title" style={styles.tileValue}>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  streakBanner: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.xl,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  tileValue: {
    fontWeight: '700',
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
