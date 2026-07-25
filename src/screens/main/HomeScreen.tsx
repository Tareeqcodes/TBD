import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, SegmentedControl } from '../../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { isRecapAvailable } from '../../lib/recap';
import { weakCategory } from '../../lib/coaching';
import { homePhrasingMessage } from '../../lib/phrasingMemory';
import { fetchSessionPrompts, warmCueAudio } from '../../services/dailyPrompts';
import { pruneOrphanRecordings } from '../../services/audioRetention';
import { logEvent } from '../../services/analytics';
import { PROMPTS_PER_SESSION, type PromptCategory } from '../../constants/prompts';
import { LANGUAGE_META } from '../../constants/languages';
import { useAppStore, type DrillMode, type SessionLength } from '../../store/useAppStore';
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

const LENGTH_OPTIONS: { label: string; value: SessionLength }[] = [
  { label: 'Quick · 3', value: 'quick' },
  { label: 'Standard · 5', value: 'standard' },
];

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
  const length = useAppStore((s) => s.preferredDrillLength);
  const setPreferredDrillLength = useAppStore((s) => s.setPreferredDrillLength);

  const [loadingMode, setLoadingMode] = useState<DrillMode | null>(null);
  // Cue text pre-generated in the background so the tap is instant, keyed by
  // mode+length. Warmed on mount / length change, consumed on start, re-warmed.
  const warmedRef = useRef<Record<string, string[]>>({});

  useEffect(() => {
    pruneOrphanRecordings();
  }, []);

  const warm = useCallback(
    (mode: DrillMode) => {
      const key = `${mode}-${length}`;
      if (warmedRef.current[key]) return;
      fetchSessionPrompts(mode, PROMPTS_PER_SESSION[length])
        .then((cues) => {
          warmedRef.current[key] = cues;
        })
        .catch(() => {});
    },
    [length]
  );

  // Pre-warm both drills' cues for the current length (cheap; makes the tap feel
  // instant). Re-runs when the length changes.
  useEffect(() => {
    warm('speed_round');
    warm('sentence_completion');
  }, [warm]);

  const today = new Date().toISOString().slice(0, 10);
  const atRisk = streak.current > 0 && streak.lastActiveDate !== today;

  // Use pre-warmed cues when ready (instant); otherwise fetch with a brief
  // loader. Then warm the premium-voice AUDIO for the chosen mode and go.
  const startDrill = async (mode: DrillMode) => {
    if (loadingMode) return;
    logEvent('home_card_tapped', { card: mode });
    const key = `${mode}-${length}`;
    let cues = warmedRef.current[key];
    if (!cues) {
      setLoadingMode(mode);
      cues = await fetchSessionPrompts(mode, PROMPTS_PER_SESSION[length]);
      setLoadingMode(null);
    }
    delete warmedRef.current[key];
    warmCueAudio(cues);
    navigation.navigate('DrillSession', { mode, sessionLength: length, customPrompts: cues });
    warm(mode); // refill for next time
  };

  const loadingFooter = (
    <View style={styles.loadingFooter}>
      <ActivityIndicator size="small" color={colors.accent} />
      <AppText variant="caption" color={colors.textMuted}>
        Getting your cues ready…
      </AppText>
    </View>
  );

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
        🔥 Don't lose your {streak.current}day streak
      </AppText>
      <AppText variant="caption" color={colors.textMuted}>
        A quick session today keeps it alive.
      </AppText>
    </View>
  ) : weak ? (
    <Card
      icon="target"
      title={`Work on ${weak.label.toLowerCase()}`}
      subtitle={`${weak.label} cues have been your trickiest lately.`}
      onPress={() =>
        navigation.navigate('DrillSession', {
          mode: 'speed_round',
          sessionLength: length,
          coachCategory: weak.category as PromptCategory,
          sessionSeed: Math.floor(Math.random() * 1e9),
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

      {/* Session length — remembered; applies to both drills. */}
      <View style={styles.lengthRow}>
        <AppText variant="overline" color={colors.textMuted}>
          SESSION LENGTH
        </AppText>
        <SegmentedControl
          bare
          options={LENGTH_OPTIONS}
          value={length}
          onChange={setPreferredDrillLength}
          getA11yLabel={(o) => `${o.label} session`}
        />
      </View>

      <View style={styles.cards}>
        <Card
          icon="zap"
          title="Speed Round"
          subtitle="Answer quick questions out loud, back to back."
          footer={loadingMode === 'speed_round' ? loadingFooter : undefined}
          onPress={() => startDrill('speed_round')}
        />
        <Card
          icon="edit-3"
          title="Sentence Completion"
          subtitle="Finish each sentence naturally  fast."
          footer={loadingMode === 'sentence_completion' ? loadingFooter : undefined}
          onPress={() => startDrill('sentence_completion')}
        />
        {phrasingLine ? (
          <AppText variant="caption" color={colors.textMuted} style={styles.phrasingLine}>
            {phrasingLine}
          </AppText>
        ) : null}
        <Card
          icon="layers"
          title="Explore practice"
          subtitle="Conversation rehearsal, curveballs & more."
          onPress={() => {
            logEvent('home_card_tapped', { card: 'practice_library' });
            navigation.navigate('Practice');
          }}
        />
      </View>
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
  streakChip: {
    backgroundColor: colors.surface,
    ...shadows.card,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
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
  lengthRow: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  cards: {
    gap: spacing.md,
  },
  loadingFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  phrasingLine: {
    marginTop: -spacing.xs,
    paddingHorizontal: spacing.xs,
  },
});
