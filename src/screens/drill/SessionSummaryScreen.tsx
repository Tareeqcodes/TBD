import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag, MilestoneModal } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { formatReflex, naturalnessLabel, worstNaturalness } from '../../lib/metrics';
import { levelFromXp } from '../../lib/gamification';
import { badgeById } from '../../lib/badges';
import { sessionPhrasingMessage } from '../../lib/phrasingMemory';
import { ShareCard } from '../../components/ShareCard';
import { shareCard } from '../../lib/share';
import { APP_NAME } from '../../constants/brand';
import { useAppStore, type SessionOutcome } from '../../store/useAppStore';
import { logEvent } from '../../services/analytics';
import { haptics } from '../../lib/haptics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

// Verdict color is ink for every state — the words carry the meaning.
const toneColor = (_tone: 'success' | 'warning' | 'danger') => colors.text;

let styles: ReturnType<typeof makeStyles>;

export function SessionSummaryScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { repsCompleted } = route.params;

  // Snapshot the session stats before the streak/session math runs.
  const stats = useMemo(() => {
    const { sessionScores, sessionReflexes, sessionNaturalness, sessionIssues } =
      useAppStore.getState();
    const avgScore = sessionScores.length
      ? Math.round(sessionScores.reduce((s, n) => s + n, 0) / sessionScores.length)
      : null;
    const bestReflex = sessionReflexes.length ? Math.min(...sessionReflexes) : null;
    const natRating = worstNaturalness(sessionNaturalness);
    return { avgScore, bestReflex, natRating, issues: sessionIssues, hasNat: sessionNaturalness.length > 0 };
  }, []);

  const nat = stats.natRating ? naturalnessLabel(stats.natRating) : null;
  // One phrasing line for the session (most impactful; prefer the positive).
  const phrasingSummary = useMemo(
    () => sessionPhrasingMessage(useAppStore.getState().sessionPhrasingChanges),
    []
  );

  // Apply the daily streak + session badges exactly once.
  const [outcome, setOutcome] = useState<SessionOutcome | null>(null);
  const [milestoneDismissed, setMilestoneDismissed] = useState(false);
  useEffect(() => {
    const o = useAppStore.getState().registerSessionCompleted();
    setOutcome(o);
    if (o.milestone || o.isStreakBest || o.newBadges.length > 0) haptics.success();
    logEvent('session_completed', {
      reps: repsCompleted,
      avgScore: stats.avgScore,
      bestReflexMs: stats.bestReflex,
      issues: stats.issues,
      streak: useAppStore.getState().streak.current,
    });
  }, []);

  const streak = useAppStore((s) => s.streak);
  const xp = useAppStore((s) => s.xp);

  // Share card LEADS with naturalness (the product), not speed.
  const cardRef = useRef<View>(null);
  const share = useMemo(() => {
    if (stats.hasNat && stats.issues > 0) {
      return {
        eyebrow: 'Today',
        value: `${stats.issues}`,
        unit: stats.issues === 1 ? 'phrasing learned' : 'phrasings learned',
        caption: `${repsCompleted} reps 💪`,
        message: `Learned ${stats.issues} more natural way${stats.issues === 1 ? '' : 's'} to say things on ${APP_NAME} 🗣️`,
      };
    }
    if (stats.hasNat) {
      return {
        eyebrow: 'Naturalness',
        value: 'Natural',
        unit: 'today',
        caption: `${repsCompleted} reps 💪`,
        message: `Sounded natural across ${repsCompleted} reps on ${APP_NAME} 🗣️`,
      };
    }
    return {
      eyebrow: 'On a roll',
      value: `${streak.current}`,
      unit: 'day streak',
      caption: `${repsCompleted} reps 💪`,
      message: `${streak.current}-day streak on ${APP_NAME} 🔥`,
    };
  }, [stats, streak.current, repsCompleted]);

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
          <AppText variant="body" color={colors.textMuted} mono>{repsCompleted}</AppText>
          {` ${repsCompleted === 1 ? 'rep' : 'reps'} · +`}
          <AppText variant="body" color={colors.textMuted} mono>{outcome?.sessionXp ?? 0}</AppText>
          {' XP'}
        </AppText>
        {phrasingSummary ? (
          <AppText variant="caption" color={colors.textMuted} center style={styles.phrasingSummary}>
            {phrasingSummary}
          </AppText>
        ) : null}
      </View>

      {/* HERO cards — naturalness-led */}
      <View style={styles.tiles}>
        <View style={styles.tile}>
          <Tag label="🗣️ NATURALNESS" color={colors.text} />
          <AppText variant="title" color={nat ? toneColor(nat.tone) : colors.textFaint} style={styles.tileValue}>
            {nat ? nat.label : 'Not scored'}
          </AppText>
        </View>
        <View style={styles.tile}>
          <Tag label="🔧 TO FIX" color={colors.text} />
          <AppText
            variant="display"
            color={stats.issues > 0 ? colors.text : colors.text}
            style={styles.tileValue}
            mono
          >
            {stats.hasNat ? stats.issues : '—'}
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {stats.issues === 1 ? 'phrasing to fix' : 'phrasings to fix'}
          </AppText>
        </View>
      </View>

      {/* Demoted speed/habit metrics */}
      <View style={styles.secondaryRow}>
        <AppText variant="caption" color={colors.textMuted}>
          Fastest{' '}
          <AppText variant="caption" color={colors.textMuted} mono>{formatReflex(stats.bestReflex)}</AppText>
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          Avg fluency{' '}
          <AppText variant="caption" color={colors.textMuted} mono>{stats.avgScore ?? '—'}</AppText>
        </AppText>
      </View>

      <View style={styles.streakBanner}>
        <AppText variant="heading" color={colors.amber} mono>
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
        <Button label="Share" icon="share-2" variant="secondary" onPress={() => shareCard(cardRef, share.message)} />
        <Button label="Back to dashboard" onPress={() => navigation.popToTop()} />
      </View>

      <View style={styles.offscreen} pointerEvents="none">
        <ShareCard
          ref={cardRef}
          eyebrow={share.eyebrow}
          value={share.value}
          unit={share.unit}
          caption={share.caption}
        />
      </View>

      <MilestoneModal
        milestone={milestoneDismissed ? null : outcome?.milestone ?? null}
        onDismiss={() => setMilestoneDismissed(true)}
      />
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  hero: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  phrasingSummary: {
    maxWidth: 300,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.surface,
    ...shadows.card,
    borderRadius: radius.card,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  tileValue: {
    fontWeight: '700',
  },
  secondaryRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.lg,
    marginTop: spacing.md,
  },
  streakBanner: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
  },
  badges: {
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.amberSoft,
    borderRadius: radius.card,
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
