import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { BADGES } from '../../lib/badges';
import { detectPatterns } from '../../lib/coaching';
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
  const streak = useAppStore((s) => s.streak);
  const activeDays = useAppStore((s) => s.activeDays);
  const earnedBadges = useAppStore((s) => s.badges);
  const earnedSet = useMemo(() => new Set(earnedBadges), [earnedBadges]);
  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const canBeforeAfter = entitled(isSubscribed, 'before_after');
  const canDeepCoaching = entitled(isSubscribed, 'deep_coaching');
  const allPatterns = useMemo(() => detectPatterns(repLog), [repLog]);
  // Free: most recent pattern only. Paid (or dev-unlocked): the full list.
  const patterns = canDeepCoaching ? allPatterns.slice(0, 3) : allPatterns.slice(0, 1);
  const lockedInsights = !canDeepCoaching && allPatterns.length > 1;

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

      <AppText variant="label" color={colors.textMuted} style={styles.sectionLabel}>
        COACHING
      </AppText>
      {patterns.length > 0 ? (
        patterns.map((p) => (
          <View key={p.id} style={styles.insight}>
            <AppText variant="label">{p.observation}</AppText>
            <AppText variant="caption" color={colors.textMuted} style={styles.insightTip}>
              💡 {p.tip}
            </AppText>
          </View>
        ))
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Keep drilling — patterns appear here once we've seen a handful of reps.
        </AppText>
      )}
      {lockedInsights ? (
        <Button
          label="🔒  Unlock all coaching insights"
          variant="ghost"
          onPress={() => navigation.navigate('Paywall')}
          style={styles.hearBtn}
        />
      ) : null}
      <Button
        label={canBeforeAfter ? '🎧  Hear your progress' : '🔒  Hear your progress (Pro)'}
        variant="secondary"
        onPress={() => navigation.navigate(canBeforeAfter ? 'BeforeAfter' : 'Paywall')}
        style={styles.hearBtn}
      />

      <AppText variant="label" color={colors.textMuted} style={styles.sectionLabel}>
        BADGES
      </AppText>
      <View style={styles.badges}>
        {BADGES.map((b) => {
          const earned = earnedSet.has(b.id);
          return (
            <View key={b.id} style={[styles.badge, !earned && styles.badgeLocked]}>
              <AppText variant="title" style={!earned ? styles.lockedEmoji : undefined}>
                {earned ? b.emoji : '🔒'}
              </AppText>
              <View style={styles.badgeText}>
                <AppText variant="label" color={earned ? colors.text : colors.lockedText}>
                  {b.title}
                </AppText>
                <AppText variant="caption" color={earned ? colors.textMuted : colors.lockedText}>
                  {b.description}
                </AppText>
              </View>
            </View>
          );
        })}
      </View>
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

const makeStyles = () => StyleSheet.create({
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
  insight: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.xs,
  },
  insightTip: {
    marginTop: spacing.xs,
  },
  hearBtn: {
    marginTop: spacing.sm,
  },
  badges: {
    gap: spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
  },
  badgeLocked: {
    backgroundColor: colors.locked,
    borderColor: 'transparent',
  },
  lockedEmoji: {
    opacity: 0.7,
  },
  badgeText: {
    flex: 1,
    gap: 2,
  },
});

