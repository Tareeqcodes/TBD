import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button, Icon } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { isRecapAvailable } from '../../lib/recap';
import { weakCategory } from '../../lib/coaching';
import { homePhrasingMessage } from '../../lib/phrasingMemory';
import { ensureDailyPrompts } from '../../services/dailyPrompts';
import { pruneOrphanRecordings } from '../../services/audioRetention';
import { logEvent } from '../../services/analytics';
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

function greetingForHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

// The Morning Warm-up ritual targets 3 reps/day.
const WARMUP_TARGET = 3;

let styles: ReturnType<typeof makeStyles>;

export function HomeScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const streak = useAppStore((s) => s.streak);
  const activeDaysCount = useAppStore((s) => s.activeDays.length);
  const lastRecapSeenDays = useAppStore((s) => s.lastRecapSeenDays);
  const recapReady = isRecapAvailable(activeDaysCount, lastRecapSeenDays);

  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const weak = useMemo(() => weakCategory(repLog), [repLog]);
  const phrasings = useAppStore((s) => s.phrasings);
  const phrasingLine = useMemo(() => homePhrasingMessage(phrasings), [phrasings]);

  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const languages = useAppStore((s) => s.languages);
  const setActiveLanguage = useAppStore((s) => s.setActiveLanguage);
  const handsFree = useAppStore((s) => s.handsFreeModeEnabled);

  // Refetch the morning prompts for whichever language is active.
  useEffect(() => {
    ensureDailyPrompts();
  }, [activeLanguage]);

  useEffect(() => {
    pruneOrphanRecordings();
  }, []);

  const today = new Date().toISOString().slice(0, 10);
  const atRisk = streak.current > 0 && streak.lastActiveDate !== today;

  // Today's warm-up progress — only Morning Warm-up (ritual) reps count, derived
  // from the rep log (no separate state). Old reps without the flag are ignored.
  const warmupRepsToday = useMemo(
    () => repLog.filter((r) => r.ritual && r.createdAt.slice(0, 10) === today).length,
    [repLog, today]
  );
  const warmupDone = warmupRepsToday >= WARMUP_TARGET;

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
      <AppText variant="label" color={colors.text}>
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

      {/* Time-of-day greeting + streak in one tidy row */}
      <View style={styles.header}>
        <AppText variant="largeTitle" style={styles.greeting} numberOfLines={1}>
          {greetingForHour()}
        </AppText>
        <View style={styles.streakChip}>
          <AppText variant="heading" color={colors.amber} mono>
            {flameForStreak(streak.current)} {streak.current}
          </AppText>
        </View>
      </View>

      {nudge}

      <View style={styles.cards}>
        <Card
          icon="sunrise"
          title="Morning Warm-up"
          subtitle={
            handsFree ? '3 Speed Rounds · 🎧 hands-free' : '3 Speed Rounds, back to back.'
          }
          style={warmupDone ? styles.cardDim : undefined}
          footer={
            warmupDone ? (
              <View style={styles.warmupDoneRow}>
                <Icon name="check" size={16} color={colors.amber} />
                <AppText variant="caption" color={colors.textMuted}>
                  Done today
                </AppText>
              </View>
            ) : (
              <View style={styles.todayDots}>
                {Array.from({ length: WARMUP_TARGET }).map((_, i) => (
                  <View
                    key={i}
                    style={[styles.todayDot, i < warmupRepsToday && styles.todayDotOn]}
                  />
                ))}
              </View>
            )
          }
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
        {phrasingLine ? (
          <AppText variant="caption" color={colors.textMuted} style={styles.phrasingLine}>
            {phrasingLine}
          </AppText>
        ) : null}
        <Card
          icon="layers"
          title="Explore practice"
          subtitle="Conversation prep, curveballs & more."
          onPress={() => {
            logEvent('home_card_tapped', { card: 'practice_library' });
            navigation.navigate('Practice');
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
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  greeting: {
    flex: 1,
    paddingRight: spacing.md,
  },
  warmupDoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  cardDim: {
    opacity: 0.65,
  },
  streakChip: {
    backgroundColor: colors.surface,
    ...shadows.card,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  todayDots: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  todayDot: {
    flex: 1,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  todayDotOn: {
    backgroundColor: colors.amber,
  },
  nudge: {
    marginBottom: spacing.lg,
  },
  coachAccent: {
    borderColor: colors.borderStrong,
  },
  riskBanner: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
    gap: spacing.xs,
  },
  cards: {
    gap: spacing.md,
  },
  phrasingLine: {
    marginTop: -spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  adhoc: {
    marginTop: spacing.xl,
  },
});
