import React, { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Button, SectionHeader, Icon } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import { flushPendingReps } from '../../services/repRetry';
import { slipperyPhrasings, type PhrasingMemory } from '../../lib/phrasingMemory';
import type { RootStackParamList } from '../../navigation/types';

// Progress = the natural phrasings you're collecting (real skill), not points.
// "You own these now" = phrasings corrected at least once; "still slippery" =
// recurring misses. Both driven by the local phrasing memory.
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

let styles: ReturnType<typeof makeStyles>;

export function ProgressScreen() {
  styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const phrasings = useAppStore((s) => s.phrasings);
  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const pendingCount = useAppStore((s) => s.pendingReps.length);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const canBeforeAfter = entitled(isSubscribed, 'before_after');

  const { owned, tricky } = useMemo(() => {
    const trickyList = slipperyPhrasings(phrasings, 8);
    const trickySet = new Set(trickyList.map((p) => p.said));
    const ownedList = phrasings
      .filter((p) => p.fixedCount >= 1 && !trickySet.has(p.said))
      .sort((a, b) => b.fixedCount - a.fixedCount)
      .slice(0, 12);
    return { owned: ownedList, tricky: trickyList };
  }, [phrasings]);

  const learnedCount = useMemo(
    () => phrasings.filter((p) => p.fixedCount >= 1).length,
    [phrasings]
  );

  // Reps per day over the last 7 days (oldest → today), for the weekly chart.
  const week = useMemo(() => {
    const days: { label: string; count: number; isToday: boolean }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const count = repLog.filter((r) => r.createdAt.slice(0, 10) === iso).length;
      days.push({ label: DAY_LETTERS[d.getDay()], count, isToday: i === 0 });
    }
    return days;
  }, [repLog]);
  const maxCount = Math.max(1, ...week.map((d) => d.count));

  return (
    <Screen scroll>
      <AppText variant="largeTitle">
        Your{'\n'}phrasebook
      </AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.intro}>
        Phrases you used to get wrong, and now don't.
      </AppText>

      {pendingCount > 0 ? (
        <Pressable
          onPress={() => flushPendingReps()}
          accessibilityRole="button"
          accessibilityLabel={`${pendingCount} reps still scoring — tap to retry now`}
          style={styles.pending}
        >
          <Icon name="rotate-cw" size={14} color={colors.textMuted} />
          <AppText variant="caption" color={colors.textMuted}>
            {pendingCount} {pendingCount === 1 ? 'rep is' : 'reps are'} still scoring — tap to retry
          </AppText>
        </Pressable>
      ) : null}

      {/* Hero — how many you own */}
      <View style={styles.heroCard}>
        <AppText color={colors.onLime} style={styles.heroNum} mono>
          {learnedCount}
        </AppText>
        <View style={styles.heroText}>
          <AppText variant="heading" color={colors.onLime}>
            phrasings you own.
          </AppText>
          {tricky.length > 0 ? (
            <AppText variant="body" color={colors.onLime}>
              {tricky.length} more {tricky.length === 1 ? 'is' : 'are'} close.
            </AppText>
          ) : null}
        </View>
      </View>

      {/* Weekly activity */}
      <View style={styles.week}>
        {week.map((d, i) => {
          const h = Math.round((d.count / maxCount) * 100);
          return (
            <View key={i} style={styles.dayCol}>
              <View style={styles.barTrack}>
                {d.count > 0 ? (
                  <View
                    style={[
                      styles.barFill,
                      { height: `${Math.max(12, h)}%` },
                      d.isToday && styles.barToday,
                    ]}
                  />
                ) : null}
              </View>
              <AppText
                variant="caption"
                color={d.isToday ? colors.text : colors.textFaint}
                style={styles.dayLabel}
              >
                {d.label}
              </AppText>
            </View>
          );
        })}
      </View>

      <Button
        label={canBeforeAfter ? 'Hear your before & after' : 'Hear your before & after (Pro)'}
        icon={canBeforeAfter ? 'headphones' : 'lock'}
        variant="secondary"
        onPress={() =>
          canBeforeAfter
            ? navigation.navigate('BeforeAfter')
            : navigation.navigate('Paywall', { context: 'before_after' })
        }
        style={styles.improveBtn}
      />

      <SectionHeader>LOCKED IN</SectionHeader>
      {owned.length ? (
        owned.map((p) => <PhraseCard key={p.said} entry={p} />)
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Nail a more natural rephrasing and it lands here.
        </AppText>
      )}

      <SectionHeader>STILL SLIPPERY</SectionHeader>
      {tricky.length ? (
        <>
          <Button
            label={`Drill ${tricky.length === 1 ? 'this phrase' : `these ${tricky.length}`}`}
            icon="mic"
            variant="lime"
            onPress={() => navigation.navigate('PhraseDrill')}
            style={styles.drillBtn}
          />
          {tricky.map((p) => (
            <PhraseCard
              key={p.said}
              entry={p}
              recurring
              onPress={() => navigation.navigate('PhraseDrill')}
            />
          ))}
        </>
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Nothing recurring yet  keep practicing.
        </AppText>
      )}
    </Screen>
  );
}

function PhraseCard({
  entry,
  recurring,
  onPress,
}: {
  entry: PhrasingMemory;
  recurring?: boolean;
  onPress?: () => void;
}) {
  // Mastery dots: how many clean fixes so far (capped at 3).
  const dots = Math.min(3, Math.max(0, entry.fixedCount));
  return (
    <View style={[styles.phrase, recurring && styles.phraseSlippery]}>
      <View style={styles.phraseTop}>
        <AppText variant="body" style={styles.phraseText}>
          <AppText variant="body" color={colors.textFaint} style={styles.said}>
            "{entry.said}"
          </AppText>
          {'  →  '}
          <AppText variant="body" color={colors.text} style={styles.better}>
            "{entry.natural}"
          </AppText>
        </AppText>
        {!recurring ? (
          <View style={styles.dots}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={[styles.dot, i < dots && styles.dotOn]} />
            ))}
          </View>
        ) : null}
      </View>
      {recurring ? (
        <AppText variant="caption" color={colors.coral} style={styles.slipMeta}>
          seen{' '}
          <AppText variant="caption" color={colors.coral} mono>
            {entry.count}
          </AppText>
          × — drill it
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    intro: { marginTop: spacing.xs },
    pending: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.md,
      alignSelf: 'flex-start',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs + 1,
    },
    heroCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      borderRadius: radius.xl,
      padding: spacing.lg,
      marginTop: spacing.lg,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    heroNum: { fontSize: 56, lineHeight: 58, letterSpacing: -2, color: colors.onLime },
    heroText: { flex: 1, gap: 2 },
    week: {
      flexDirection: 'row',
      gap: spacing.xs + 2,
      marginTop: spacing.lg,
    },
    dayCol: { flex: 1, alignItems: 'center' },
    barTrack: {
      alignSelf: 'stretch',
      height: 46,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      justifyContent: 'flex-end',
      overflow: 'hidden',
    },
    barFill: {
      backgroundColor: colors.text,
      borderTopLeftRadius: radius.sm - 2,
      borderTopRightRadius: radius.sm - 2,
    },
    barToday: { backgroundColor: colors.coral },
    dayLabel: { marginTop: spacing.xs },
    improveBtn: { marginTop: spacing.lg },
    drillBtn: { marginBottom: spacing.md },
    phrase: {
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      borderRadius: radius.lg,
      padding: spacing.md,
      marginBottom: spacing.sm,
      gap: spacing.xs,
      ...stickerShadow(colors.borderStrong),
    },
    phraseSlippery: {
      borderStyle: 'dashed',
      borderColor: colors.coral,
      boxShadow: 'none',
    },
    phraseTop: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    phraseText: { flex: 1 },
    said: { textDecorationLine: 'line-through' },
    better: { fontFamily: fonts.bold },
    dots: { flexDirection: 'row', gap: 3 },
    dot: {
      width: 7,
      height: 7,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surfaceAlt,
    },
    dotOn: { backgroundColor: colors.lime },
    slipMeta: {},
  });
