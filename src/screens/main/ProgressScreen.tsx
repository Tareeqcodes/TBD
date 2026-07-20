import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Screen, AppText, Button, StatTile, SectionHeader } from '../../components';
import { colors, fonts, radius, shadows, spacing, useThemedStyles } from '../../theme';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import type { PhrasingMemory } from '../../lib/phrasingMemory';
import type { RootStackParamList } from '../../navigation/types';

// Progress = the natural phrasings you're collecting (real skill), not points.
// "You own these now" = phrasings you've corrected at least once; "still
// tripping you up" = recurring misses. Both driven by the local phrasing memory.
let styles: ReturnType<typeof makeStyles>;

export function ProgressScreen() {
  styles = useThemedStyles(makeStyles);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const streak = useAppStore((s) => s.streak);
  const phrasings = useAppStore((s) => s.phrasings);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const canBeforeAfter = entitled(isSubscribed, 'before_after');

  const { owned, tricky } = useMemo(() => {
    const trickyList = phrasings
      .filter((p) => p.count - p.fixedCount >= 2)
      .sort((a, b) => b.count - b.fixedCount - (a.count - a.fixedCount))
      .slice(0, 8);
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

  return (
    <Screen scroll>
      <AppText variant="largeTitle">Progress</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.intro}>
        The natural phrasings you're collecting — your real progress.
      </AppText>

      <View style={styles.statsRow}>
        <StatTile label="Phrasings learned" value={`${learnedCount}`} size="lg" mono />
        <StatTile
          label="Day streak"
          value={`${streak.current}`}
          valueColor={colors.amber}
          size="lg"
          mono
        />
      </View>

      <Button
        label={canBeforeAfter ? 'Hear your before & after' : 'Hear your before & after (Pro)'}
        icon={canBeforeAfter ? 'headphones' : 'lock'}
        variant="secondary"
        onPress={() => navigation.navigate(canBeforeAfter ? 'BeforeAfter' : 'Paywall')}
        style={styles.improveBtn}
      />

      <SectionHeader>YOU OWN THESE NOW</SectionHeader>
      {owned.length ? (
        owned.map((p) => <PhraseCard key={p.said} entry={p} />)
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Nail a more natural rephrasing and it lands here.
        </AppText>
      )}

      <SectionHeader>STILL TRIPPING YOU UP</SectionHeader>
      {tricky.length ? (
        tricky.map((p) => <PhraseCard key={p.said} entry={p} recurring />)
      ) : (
        <AppText variant="caption" color={colors.textFaint}>
          Nothing recurring yet — keep practicing.
        </AppText>
      )}
    </Screen>
  );
}

function PhraseCard({ entry, recurring }: { entry: PhrasingMemory; recurring?: boolean }) {
  return (
    <View style={styles.phrase}>
      <AppText variant="body">
        <AppText variant="body" color={colors.textFaint} style={styles.said}>
          "{entry.said}"
        </AppText>
        {'  →  '}
        <AppText variant="body" color={colors.text} style={styles.better}>
          "{entry.natural}"
        </AppText>
      </AppText>
      {recurring ? (
        <AppText variant="caption" color={colors.textFaint}>
          seen{' '}
          <AppText variant="caption" color={colors.textFaint} mono>
            {entry.count}
          </AppText>
          ×
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    intro: { marginTop: spacing.xs },
    statsRow: {
      flexDirection: 'row',
      gap: spacing.md,
      marginTop: spacing.lg,
    },
    improveBtn: { marginTop: spacing.lg },
    phrase: {
      backgroundColor: colors.surface,
      ...shadows.card,
      borderRadius: radius.card,
      padding: spacing.md,
      marginBottom: spacing.sm,
      gap: 2,
    },
    said: { textDecorationLine: 'line-through' },
    better: { fontFamily: fonts.medium },
  });
