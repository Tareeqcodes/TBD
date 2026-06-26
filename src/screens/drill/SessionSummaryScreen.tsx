import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { formatReflex } from '../../lib/metrics';
import { levelFromXp } from '../../lib/gamification';
import { badgeById } from '../../lib/badges';
import { ShareCard } from '../../components/ShareCard';
import { shareCard } from '../../lib/share';
import { APP_NAME } from '../../constants/brand';
import { useAppStore, type SessionOutcome } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

export function SessionSummaryScreen({ route, navigation }: Props) {
  const { repsCompleted } = route.params;

  // Snapshot the session stats before the streak/session math runs.
  const sessionStats = useMemo(() => {
    const { sessionScores, sessionReflexes } = useAppStore.getState();
    const avgScore = sessionScores.length
      ? Math.round(sessionScores.reduce((s, n) => s + n, 0) / sessionScores.length)
      : null;
    const bestReflex = sessionReflexes.length ? Math.min(...sessionReflexes) : null;
    return { avgScore, bestReflex };
  }, []);

  // Apply the daily streak + session badges exactly once.
  const [outcome, setOutcome] = useState<SessionOutcome | null>(null);
  useEffect(() => {
    setOutcome(useAppStore.getState().registerSessionCompleted());
  }, []);

  const streak = useAppStore((s) => s.streak);
  const xp = useAppStore((s) => s.xp);

  // Share card emphasizes the streak (most shareable), else avg fluency.
  const cardRef = useRef<View>(null);
  const share = useMemo(() => {
    if (streak.current > 0) {
      return {
        eyebrow: 'On a roll',
        value: `${streak.current}`,
        unit: streak.current === 1 ? 'day streak' : 'day streak',
        caption: `${repsCompleted} reps today 💪`,
        message: `${streak.current}-day streak on ${APP_NAME} 🔥 ${APP_NAME} — training my English speaking reflexes.`,
      };
    }
    return {
      eyebrow: 'Session done',
      value: `${sessionStats.avgScore ?? '—'}`,
      unit: 'avg fluency',
      caption: `${repsCompleted} reps 💪`,
      message: `Training my English speaking reflexes on ${APP_NAME}`,
    };
  }, [streak.current, repsCompleted, sessionStats.avgScore]);

  return (
    <Screen scroll>
      <View style={styles.hero}>
        <AppText variant="display" center>
          ✓
        </AppText>
        <AppText variant="title" center>
          Session done
        </AppText>
        <AppText variant="body" color={colors.textMuted} center>
          {`${repsCompleted} ${repsCompleted === 1 ? 'rep' : 'reps'} · +${outcome?.sessionXp ?? 0} XP`}
        </AppText>
      </View>

      <View style={styles.streakBanner}>
        <AppText variant="heading" color={colors.accent}>
          🔥 {streak.current} day{streak.current === 1 ? '' : 's'}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          {outcome?.isComeback
            ? 'Welcome back — streak restarted'
            : outcome?.isStreakBest
              ? 'Your best streak yet'
              : `Longest ${streak.longest} · Level ${levelFromXp(xp)}`}
        </AppText>
      </View>

      <View style={styles.tiles}>
        <Stat icon="⚡" label="Fastest reflex" value={formatReflex(sessionStats.bestReflex)} />
        <Stat
          icon="🎯"
          label="Avg fluency"
          value={sessionStats.avgScore != null ? `${sessionStats.avgScore}` : '—'}
        />
      </View>

      {outcome && outcome.newBadges.length > 0 ? (
        <View style={styles.badges}>
          {outcome.newBadges.map((id) => {
            const def = badgeById(id);
            if (!def) return null;
            return (
              <View key={id} style={styles.badge}>
                <AppText variant="title">{def.emoji}</AppText>
                <View style={styles.badgeText}>
                  <AppText variant="label">Badge earned — {def.title}</AppText>
                  <AppText variant="caption" color={colors.textMuted}>
                    {def.description}
                  </AppText>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.footer}>
        <Button
          label="📤  Share"
          variant="secondary"
          onPress={() => shareCard(cardRef, share.message)}
        />
        <Button label="Back to dashboard" onPress={() => navigation.popToTop()} />
      </View>

      {/* Off-screen branded share template */}
      <View style={styles.offscreen} pointerEvents="none">
        <ShareCard
          ref={cardRef}
          eyebrow={share.eyebrow}
          value={share.value}
          unit={share.unit}
          caption={share.caption}
        />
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
  badges: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.successSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  badgeText: {
    flex: 1,
    gap: 2,
  },
  footer: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
  offscreen: {
    position: 'absolute',
    top: -10000,
    left: 0,
  },
});
