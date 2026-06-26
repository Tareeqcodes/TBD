import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button, Tag } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { levelFromXp, xpIntoLevel, XP } from '../../lib/gamification';
import { isRecapAvailable } from '../../lib/recap';
import { weakCategory } from '../../lib/coaching';
import { ensureDailyPrompts } from '../../services/dailyPrompts';
import { pruneOrphanRecordings } from '../../services/audioRetention';
import { UNLOCK_ALL } from '../../config/features';
import type { PromptCategory } from '../../constants/prompts';
import { useAppStore } from '../../store/useAppStore';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Home'>,
  NativeStackScreenProps<RootStackParamList>
>;

function flameForStreak(days: number): string {
  if (days >= 30) return '🔥🔥🔥';
  if (days >= 7) return '🔥🔥';
  return '🔥';
}

export function HomeScreen({ navigation }: Props) {
  const streak = useAppStore((s) => s.streak);
  const xp = useAppStore((s) => s.xp);
  const activeDaysCount = useAppStore((s) => s.activeDays.length);
  const lastRecapSeenDays = useAppStore((s) => s.lastRecapSeenDays);
  const recapReady = isRecapAvailable(activeDaysCount, lastRecapSeenDays);

  const repLog = useAppStore((s) => s.repLog);
  const weak = useMemo(() => weakCategory(repLog), [repLog]);

  // Fetch today's morning prompts + tidy up old saved recordings in the background.
  useEffect(() => {
    ensureDailyPrompts();
    pruneOrphanRecordings();
  }, []);

  const level = levelFromXp(xp);
  const intoLevel = xpIntoLevel(xp);
  const progress = intoLevel / XP.perLevel;
  const today = new Date().toISOString().slice(0, 10);
  const atRisk = streak.current > 0 && streak.lastActiveDate !== today;

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Tag label="TODAY" />
          <AppText variant="title" style={styles.headerTitle}>
            Your daily ritual
          </AppText>
        </View>
        <View style={styles.streakChip}>
          <AppText variant="heading" color={colors.warning}>
            {flameForStreak(streak.current)} {streak.current}
          </AppText>
        </View>
      </View>

      {/* XP / Level */}
      <View style={styles.xpCard}>
        <View style={styles.xpTop}>
          <AppText variant="label">Level {level}</AppText>
          <AppText variant="caption" color={colors.textMuted}>
            {intoLevel} / {XP.perLevel} XP
          </AppText>
        </View>
        <View style={styles.xpTrack}>
          <View style={[styles.xpFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      {recapReady ? (
        <Card
          icon="🎁"
          title="Your week in review is ready"
          subtitle="See how far you've come — and share it."
          onPress={() => navigation.navigate('Recap')}
          style={styles.recapCard}
        />
      ) : null}

      {atRisk ? (
        <View style={styles.riskBanner}>
          <AppText variant="label" color={colors.warning}>
            🔥 Don't lose your {streak.current}-day streak
          </AppText>
          <AppText variant="caption" color={colors.textMuted}>
            Do a quick session today to keep it alive.
          </AppText>
        </View>
      ) : null}

      {weak ? (
        <Card
          icon="🎯"
          title={`Work on ${weak.label.toLowerCase()}`}
          subtitle={`${weak.label} prompts have been your trickiest lately.`}
          onPress={() =>
            navigation.navigate('DrillSession', {
              mode: 'speed_round',
              sessionLength: 'quick',
              coachCategory: weak.category as PromptCategory,
            })
          }
          style={styles.coachCard}
        />
      ) : null}

      <View style={styles.cards}>
        <Card
          icon="☀️"
          title="Morning Warm-up"
          subtitle="3 Speed Rounds, back to back."
          onPress={() =>
            navigation.navigate('DrillSession', {
              mode: 'speed_round',
              sessionLength: 'quick',
              ritual: true,
              // Occasionally weave in the weak category (transparent banner shows why).
              coachCategory:
                weak && Math.random() < 0.5 ? (weak.category as PromptCategory) : undefined,
            })
          }
        />
        <Card
          icon="🗣️"
          title="Live Conversation Prep"
          subtitle="Cheat sheet for a real meeting or event."
          locked={!UNLOCK_ALL}
          onPress={() => navigation.navigate('LiveConversationPrep')}
        />
        <Card
          icon="🌙"
          title="Evening Review"
          subtitle="Practice interrupting & changing the subject."
          locked={!UNLOCK_ALL}
          onPress={() => navigation.navigate('EveningReview')}
        />
      </View>

      <View style={styles.adhoc}>
        <AppText variant="label" color={colors.textMuted}>
          Just want to drill?
        </AppText>
        <Button
          label="Ad-hoc practice"
          variant="secondary"
          onPress={() => navigation.navigate('ModePicker')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  headerText: {
    gap: spacing.sm,
  },
  headerTitle: {
    marginTop: spacing.xs,
  },
  streakChip: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  xpCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.sm,
  },
  xpTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  xpTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  xpFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  recapCard: {
    marginBottom: spacing.md,
  },
  coachCard: {
    marginBottom: spacing.md,
    borderColor: colors.accent,
  },
  riskBanner: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    gap: spacing.xs,
  },
  cards: {
    gap: spacing.md,
  },
  adhoc: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
});
