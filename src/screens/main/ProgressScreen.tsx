import React, { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Button, StatTile, SectionHeader, Icon } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { BADGES } from '../../lib/badges';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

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
// Rebuilt per theme by the root screen; child components read the current value.
let styles: ReturnType<typeof makeStyles>;

export function ProgressScreen() {
  styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { width } = useWindowDimensions();
  // Three badge tiles per row, accounting for the screen's horizontal padding + gaps.
  const badgeTileWidth = (width - spacing.lg * 2 - spacing.sm * 2) / 3;
  const streak = useAppStore((s) => s.streak);
  const activeDays = useAppStore((s) => s.activeDays);
  const earnedBadges = useAppStore((s) => s.badges);
  const earnedSet = useMemo(() => new Set(earnedBadges), [earnedBadges]);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const canBeforeAfter = entitled(isSubscribed, 'before_after');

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
      <AppText variant="largeTitle">Progress</AppText>

      <View style={styles.statsRow}>
        <StatTile label="Current streak" value={`${streak.current}`} size="lg" sub="days" mono />
        <StatTile label="Longest" value={`${streak.longest}`} size="lg" sub="days" mono />
      </View>

      <View style={styles.heatHeader}>
        <AppText variant="overline" color={colors.textMuted}>
          LAST {WEEKS} WEEKS
        </AppText>
        {practiced > 0 ? (
          <AppText variant="caption" color={colors.amber} mono>
            {practiced} / {DAYS}
          </AppText>
        ) : null}
      </View>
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
      {practiced === 0 ? (
        <AppText variant="caption" color={colors.textFaint} style={styles.note}>
          Finish a session to light up today.
        </AppText>
      ) : null}

      <Button
        label={canBeforeAfter ? 'See your improvement' : 'See your improvement (Pro)'}
        icon={canBeforeAfter ? 'trending-up' : 'lock'}
        variant="secondary"
        onPress={() => navigation.navigate(canBeforeAfter ? 'BeforeAfter' : 'Paywall')}
        style={styles.hearBtn}
      />

      <SectionHeader>BADGES</SectionHeader>
      <View style={styles.badges}>
        {BADGES.map((b) => {
          const earned = earnedSet.has(b.id);
          return (
            <View
              key={b.id}
              style={[styles.badgeTile, { width: badgeTileWidth }, !earned && styles.badgeLocked]}
              accessible
              accessibilityLabel={`${b.title}${earned ? ', earned' : ', locked'}. ${b.description}`}
            >
              <View style={styles.badgeIcon}>
                <Icon name={b.icon} size={30} color={earned ? colors.accent : colors.textFaint} />
              </View>
              <AppText
                variant="caption"
                color={earned ? colors.text : colors.lockedText}
                center
                numberOfLines={2}
                style={styles.badgeTitle}
              >
                {b.title}
              </AppText>
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  statsRow: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  heatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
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
    backgroundColor: colors.amber,
  },
  cellToday: {
    borderWidth: 2,
    borderColor: colors.amber,
  },
  note: {
    marginTop: spacing.md,
  },
  hearBtn: {
    marginTop: spacing.lg,
  },
  badges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  badgeTile: {
    backgroundColor: colors.surface,
    borderRadius: radius.card,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 96,
    justifyContent: 'center',
    ...shadows.card,
  },
  badgeLocked: {
    backgroundColor: colors.locked,
    borderColor: 'transparent',
  },
  badgeIcon: {
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeTitle: {
    marginTop: spacing.xs,
  },
});

