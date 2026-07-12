import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button, Tag } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { levelFromXp, xpIntoLevel, XP } from '../../lib/gamification';
import { isRecapAvailable } from '../../lib/recap';
import { weakCategory } from '../../lib/coaching';
import { ensureDailyPrompts } from '../../services/dailyPrompts';
import { pruneOrphanRecordings } from '../../services/audioRetention';
import { logEvent } from '../../services/analytics';
import { entitled } from '../../config/features';
import type { PromptCategory } from '../../constants/prompts';
import { LANGUAGE_META } from '../../constants/languages';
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

let styles: ReturnType<typeof makeStyles>;

export function HomeScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const streak = useAppStore((s) => s.streak);
  const xp = useAppStore((s) => s.xp);
  const activeDaysCount = useAppStore((s) => s.activeDays.length);
  const lastRecapSeenDays = useAppStore((s) => s.lastRecapSeenDays);
  const recapReady = isRecapAvailable(activeDaysCount, lastRecapSeenDays);

  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const weak = useMemo(() => weakCategory(repLog), [repLog]);

  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const languages = useAppStore((s) => s.languages);
  const setActiveLanguage = useAppStore((s) => s.setActiveLanguage);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const locked = !entitled(isSubscribed);

  // Refetch the morning prompts for whichever language is active.
  useEffect(() => {
    ensureDailyPrompts();
  }, [activeLanguage]);

  useEffect(() => {
    pruneOrphanRecordings();
  }, []);

  const level = levelFromXp(xp);
  const progress = xpIntoLevel(xp) / XP.perLevel;
  const today = new Date().toISOString().slice(0, 10);
  const atRisk = streak.current > 0 && streak.lastActiveDate !== today;

  // One contextual nudge at a time (priority order) — not a stack of banners.
  const nudge = recapReady ? (
    <Card
      icon="gift"
      title="Your week in review is ready"
      subtitle="See how far you've come — and share it."
      onPress={() => navigation.navigate('Recap')}
      style={styles.nudge}
    />
  ) : atRisk ? (
    <View style={styles.riskBanner}>
      <AppText variant="label" color={colors.warning}>
        🔥 Don't lose your {streak.current}-day streak
      </AppText>
      <AppText variant="caption" color={colors.textMuted}>
        A quick session today keeps it alive.
      </AppText>
    </View>
  ) : weak ? (
    <Card
      icon="target"
      title={`Work on ${weak.label.toLowerCase()}`}
      subtitle={`${weak.label} prompts have been your trickiest lately.`}
      onPress={() =>
        navigation.navigate('DrillSession', {
          mode: 'speed_round',
          sessionLength: 'quick',
          coachCategory: weak.category as PromptCategory,
        })
      }
      style={[styles.nudge, styles.coachAccent]}
    />
  ) : null;

  return (
    <Screen scroll>
      {/* Practice-language switcher — only when more than one is enabled. */}
      {languages.length > 1 ? (
        <View style={styles.langSwitch}>
          {languages.map((lng) => {
            const active = lng === activeLanguage;
            const meta = LANGUAGE_META[lng];
            return (
              <Pressable
                key={lng}
                onPress={() => setActiveLanguage(lng)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Practise ${meta.label}`}
                style={[styles.langItem, active && styles.langItemActive]}
              >
                <AppText variant="label" color={active ? colors.onAccent : colors.textMuted}>
                  {meta.flag} {meta.short}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {/* Header: greeting + level/streak in one tidy row */}
      <View style={styles.header}>
        <View>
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

      {/* Slim level / XP strip */}
      <View style={styles.xpStrip}>
        <AppText variant="caption" color={colors.textMuted}>
          Level {level}
        </AppText>
        <View style={styles.xpTrack}>
          <View style={[styles.xpFill, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      </View>

      {nudge}

      <View style={styles.cards}>
        <Card
          icon="sunrise"
          title="Morning Warm-up"
          subtitle="3 Speed Rounds, back to back."
          onPress={() => {
            logEvent('home_card_tapped', { card: 'morning_warmup' });
            navigation.navigate('DrillSession', {
              mode: 'speed_round',
              sessionLength: 'quick',
              ritual: true,
              coachCategory:
                weak && Math.random() < 0.5 ? (weak.category as PromptCategory) : undefined,
            });
          }}
        />
        <Card
          icon="message-circle"
          title="Live Conversation Prep"
          subtitle="Cheat sheet + a live rehearsal coach."
          locked={locked}
          onPress={() => {
            logEvent('home_card_tapped', { card: 'live_prep' });
            navigation.navigate('LiveConversationPrep');
          }}
        />
        <Card
          icon="moon"
          title="Evening Review"
          subtitle="React to conversational curveballs."
          locked={locked}
          onPress={() => {
            logEvent('home_card_tapped', { card: 'evening_review' });
            navigation.navigate('EveningReview');
          }}
        />
      </View>

      <Button
        label="Ad-hoc practice"
        variant="secondary"
        icon="mic"
        onPress={() => {
          logEvent('home_card_tapped', { card: 'adhoc' });
          navigation.navigate('ModePicker');
        }}
        style={styles.adhoc}
      />
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  langSwitch: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: 3,
    gap: 3,
    marginBottom: spacing.md,
  },
  langItem: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  langItemActive: {
    backgroundColor: colors.accent,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: spacing.lg,
  },
  headerTitle: {
    marginTop: spacing.sm,
  },
  streakChip: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  xpStrip: {
    gap: spacing.xs,
    marginBottom: spacing.lg,
  },
  xpTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    overflow: 'hidden',
  },
  xpFill: {
    height: '100%',
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  nudge: {
    marginBottom: spacing.lg,
  },
  coachAccent: {
    borderColor: colors.accent,
  },
  riskBanner: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.xs,
  },
  cards: {
    gap: spacing.md,
  },
  adhoc: {
    marginTop: spacing.xl,
  },
});
