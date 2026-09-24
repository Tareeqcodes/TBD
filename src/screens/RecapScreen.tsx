import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag, Icon, type IconName } from '../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { formatReflex } from '../lib/metrics';
import { computeRecap, RECAP_INTERVAL_DAYS } from '../lib/recap';
import { ShareCard } from '../components/ShareCard';
import { shareCard } from '../lib/share';
import { APP_NAME } from '../constants/brand';
import { useAppStore } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Recap'>;

let styles: ReturnType<typeof makeStyles>;

export function RecapScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const markRecapSeen = useAppStore((s) => s.markRecapSeen);

  // Snapshot stats, then mark the recap seen so it won't resurface for a week.
  const stats = useMemo(() => {
    const s = useAppStore.getState();
    const lp = s.byLang[s.activeLanguage];
    return computeRecap({
      activeDays: s.activeDays,
      totalReps: s.totalReps,
      bestReflexMs: lp.bestReflexMs,
      bestCombo: lp.bestCombo,
      scoreHistory: lp.scoreHistory,
      repLog: lp.repLog,
    });
  }, []);
  useEffect(() => {
    markRecapSeen();
  }, [markRecapSeen]);

  const cardRef = useRef<View>(null);
  const share = useMemo(() => {
    // Lead with the naturalness skill (the product), not speed.
    if (stats.phrasingsLearned > 0) {
      return {
        eyebrow: `Last ${RECAP_INTERVAL_DAYS} days`,
        value: `${stats.phrasingsLearned}`,
        unit: 'phrasings learned',
        caption: `${stats.daysPracticed} days practiced 💪`,
        message: `Learned ${stats.phrasingsLearned} more natural ways to say things on ${APP_NAME} this week 🗣️`,
      };
    }
    return {
      eyebrow: `Last ${RECAP_INTERVAL_DAYS} days`,
      value: `${stats.totalReps}`,
      unit: 'reps practiced',
      caption: `${stats.daysPracticed} days practiced 💪`,
      message: `${stats.totalReps} speaking reps and counting on ${APP_NAME} 🔥`,
    };
  }, [stats]);

  return (
    <Screen scroll>
      <Tag label="YOUR WEEK IN REVIEW" color={colors.text} />
      <AppText variant="title" style={styles.title}>
        Look how far you've come
      </AppText>

      <View style={styles.grid}>
        <RecapStat
          label="Phrasings learned"
          value={`${stats.phrasingsLearned}`}
          icon="🗣️"
          highlight={stats.phrasingsLearned > 0}
        />
        <RecapStat label="Days practiced" value={`${stats.daysPracticed}`} icon="📅" />
        <RecapStat label="Total reps" value={`${stats.totalReps}`} icon="🎙️" />
        <RecapStat label="Fastest reflex" value={formatReflex(stats.fastestReflexMs)} icon="⚡" />
        <RecapStat label="Longest combo" value={`${stats.longestCombo}`} icon="🔥" />
        <RecapStat
          label="Fluency change"
          value={stats.improvement != null ? `${stats.improvement >= 0 ? '+' : ''}${stats.improvement}` : '—'}
          iconName="trending-up"
          highlight={stats.improvement != null && stats.improvement > 0}
        />
      </View>

      <View style={styles.footer}>
        <Button label="Share my week" icon="share-2" onPress={() => shareCard(cardRef, share.message)} />
        <Button label="Done" variant="ghost" onPress={() => navigation.goBack()} />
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
    </Screen>
  );
}

function RecapStat({
  label,
  value,
  icon,
  iconName,
  highlight,
}: {
  label: string;
  value: string;
  icon?: string;
  iconName?: IconName;
  highlight?: boolean;
}) {
  return (
    <View style={[styles.stat, highlight && styles.statHighlight]}>
      <View style={styles.statLabelRow}>
        {iconName ? (
          <Icon name={iconName} size={13} color={highlight ? colors.onLime : colors.textFaint} />
        ) : null}
        <AppText variant="caption" color={highlight ? colors.onLime : colors.textMuted}>
          {iconName ? label : `${icon} ${label}`}
        </AppText>
      </View>
      <AppText variant="title" color={highlight ? colors.onLime : colors.text} style={styles.statValue}>
        {value}
      </AppText>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  title: {
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  stat: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  statHighlight: {
    backgroundColor: colors.lime,
  },
  statLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  statValue: {
    fontWeight: '700',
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
