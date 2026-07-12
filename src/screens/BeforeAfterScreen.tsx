import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, Tag } from '../components';
import { colors, radius, spacing, useThemedStyles } from '../theme';
import { CATEGORY_LABELS, type PromptCategory } from '../constants/prompts';
import { useAppStore, type RepLogEntry } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'BeforeAfter'>;

function shortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

// Find the category with the most recorded, scored reps, then its earliest +
// latest entry — the strongest "proof it's working" comparison.
function findPair(repLog: RepLogEntry[]): { category: string; then: RepLogEntry; now: RepLogEntry } | null {
  const usable = repLog.filter((r) => r.audioUri && r.score != null && r.category && r.category !== 'unknown');
  const byCat = new Map<string, RepLogEntry[]>();
  for (const r of usable) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category)!.push(r);
  }
  let best: { category: string; reps: RepLogEntry[] } | null = null;
  for (const [category, reps] of byCat) {
    if (reps.length >= 2 && (!best || reps.length > best.reps.length)) best = { category, reps };
  }
  if (!best) return null;
  return { category: best.category, then: best.reps[0], now: best.reps[best.reps.length - 1] };
}

let styles: ReturnType<typeof makeStyles>;

export function BeforeAfterScreen(_props: Props) {
  styles = useThemedStyles(makeStyles);
  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const pair = useMemo(() => findPair(repLog), [repLog]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  }, []);

  if (!pair) {
    return (
      <Screen center>
        <View style={styles.empty}>
          <AppText variant="display" center>
            🎧
          </AppText>
          <AppText variant="title" center>
            Not enough reps yet
          </AppText>
          <AppText variant="body" color={colors.textMuted} center>
            Record a few reps in the same category and you'll be able to hear yourself improve,
            side by side.
          </AppText>
        </View>
      </Screen>
    );
  }

  const label = CATEGORY_LABELS[pair.category as PromptCategory] ?? pair.category;
  const delta =
    pair.now.score != null && pair.then.score != null ? pair.now.score - pair.then.score : null;

  return (
    <Screen scroll>
      <Tag label="HEAR YOUR PROGRESS" color={colors.text} />
      <AppText variant="title" style={styles.title}>
        {label}: then vs now
      </AppText>
      {delta != null ? (
        <AppText variant="body" color={delta >= 0 ? colors.success : colors.textMuted}>
          {delta >= 0 ? `Your fluency is up ${delta} points 📈` : 'Keep going — consistency wins.'}
        </AppText>
      ) : null}

      <ClipCard title="THEN" rep={pair.then} />
      <ClipCard title="NOW" rep={pair.now} accent />
    </Screen>
  );
}

function ClipCard({ title, rep, accent }: { title: string; rep: RepLogEntry; accent?: boolean }) {
  const player = useAudioPlayer(rep.audioUri ?? undefined);
  const status = useAudioPlayerStatus(player);

  const toggle = () => {
    if (!rep.audioUri) return;
    if (status.playing) player.pause();
    else {
      if (status.didJustFinish) player.seekTo(0);
      player.play();
    }
  };

  return (
    <View style={[styles.clip, accent && styles.clipAccent]}>
      <View style={styles.clipHead}>
        <AppText variant="caption" color={colors.textMuted}>
          {title} · {shortDate(rep.createdAt)}
        </AppText>
        <AppText variant="title" color={accent ? colors.success : colors.text}>
          {rep.score ?? '—'}
        </AppText>
      </View>
      <AppText variant="caption" color={colors.textFaint} numberOfLines={2} style={styles.clipPrompt}>
        “{rep.promptText}”
      </AppText>
      <Button
        label={status.playing ? '❚❚  Pause' : status.didJustFinish ? '↻  Replay' : '▶︎  Play'}
        variant="secondary"
        onPress={toggle}
      />
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  empty: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  title: {
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  clip: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  clipAccent: {
    borderColor: colors.success,
  },
  clipHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  clipPrompt: {
    marginBottom: spacing.xs,
  },
});
