import React, { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from 'expo-audio';
import { Screen, AppText, Button, StatTile, SectionHeader, Icon } from '../components';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { flushPendingReps } from '../services/repRetry';
import { formatReflex } from '../lib/metrics';
import { detectPatterns } from '../lib/coaching';
import { CATEGORY_LABELS, type PromptCategory } from '../constants/prompts';
import { LANGUAGE_META } from '../constants/languages';
import { useAppStore, type RepLogEntry } from '../store/useAppStore';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'BeforeAfter'>;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function shortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

interface Pair {
  category: string;
  then: RepLogEntry;
  now: RepLogEntry;
  sameCategory: boolean;
}

// Pick the strongest then/now pair. Prefer the most-practiced real category
// (apples-to-apples), but fall back to the overall oldest vs newest recording
// so morning warm-ups / rehearsals (category 'unknown') still qualify.
function findPair(repLog: RepLogEntry[]): Pair | null {
  const withAudio = repLog.filter((r) => r.audioUri);
  if (withAudio.length < 2) return null;

  const categorised = withAudio.filter(
    (r) => r.score != null && r.category && r.category !== 'unknown'
  );
  const byCat = new Map<string, RepLogEntry[]>();
  for (const r of categorised) {
    if (!byCat.has(r.category)) byCat.set(r.category, []);
    byCat.get(r.category)!.push(r);
  }
  let best: { category: string; reps: RepLogEntry[] } | null = null;
  for (const [category, reps] of byCat) {
    if (reps.length >= 2 && (!best || reps.length > best.reps.length)) best = { category, reps };
  }
  if (best) {
    return {
      category: best.category,
      then: best.reps[0],
      now: best.reps[best.reps.length - 1],
      sameCategory: true,
    };
  }

  // Fallback — any two recordings, oldest vs newest.
  const sorted = [...withAudio].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return {
    category: 'unknown',
    then: sorted[0],
    now: sorted[sorted.length - 1],
    sameCategory: false,
  };
}

// Streak stats + a real practice heatmap built from the persisted activeDays.
// Rebuilt per theme by the root screen; child components read the current value.
let styles: ReturnType<typeof makeStyles>;

export function BeforeAfterScreen(_props: Props) {
  styles = useThemedStyles(makeStyles);
  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const lang = useAppStore((s) => s.byLang[s.activeLanguage]);
  const totalReps = useAppStore((s) => s.totalReps);

  const repLog = lang.repLog;
  const pendingCount = useAppStore((s) => s.pendingReps.length);
  const pair = useMemo(() => findPair(repLog), [repLog]);
  const patterns = useMemo(() => detectPatterns(repLog).slice(0, 3), [repLog]);

  const natMix = useMemo(() => {
    const acc = { natural: 0, a_little_off: 0, unnatural: 0 };
    for (const r of repLog) if (r.naturalness) acc[r.naturalness] += 1;
    return { ...acc, total: acc.natural + acc.a_little_off + acc.unnatural };
  }, [repLog]);

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
  }, []);

  const langLabel = LANGUAGE_META[activeLanguage].label;
  const delta =
    pair && pair.now.score != null && pair.then.score != null
      ? pair.now.score - pair.then.score
      : null;

  return (
    <Screen scroll>
      <AppText variant="largeTitle">Your progress</AppText>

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
      {/* <AppText variant="body" color={colors.textMuted} style={styles.intro}>
        See  and hear  how your {langLabel} is trending across every rep.
      </AppText> */}

      {/* Summary tiles */}
      <View style={styles.statsRow}>
        <StatTile label="Reps" value={`${totalReps}`} mono />
        <StatTile
          label="Best fluency"
          value={lang.bestFluencyScore != null ? `${lang.bestFluencyScore}` : '—'}
          mono
        />
        <StatTile label="Best reflex" value={formatReflex(lang.bestReflexMs)} mono />
      </View>

      {/* Coaching — what to work on next */}
      <SectionLabel>COACHING</SectionLabel>
      {patterns.length > 0 ? (
        <View style={styles.coachCard}>
          {patterns.map((p, i) => (
            <View key={p.id} style={[styles.coachItem, i > 0 && styles.coachDivider]}>
              <AppText variant="label">{p.observation}</AppText>
              <AppText variant="caption" color={colors.textMuted} style={styles.coachTip}>
                {p.tip}
              </AppText>
            </View>
          ))}
        </View>
      ) : (
        <EmptyNote>Patterns to work on appear here once we&apos;ve seen a handful of reps.</EmptyNote>
      )}

      {/* Fluency trend */}
      <SectionLabel>FLUENCY OVER TIME</SectionLabel>
      {lang.scoreHistory.length >= 3 ? (
        <TrendCard
          values={lang.scoreHistory}
          betterWhen="higher"
          format={(n) => `${Math.round(n)}`}
        />
      ) : (
        <EmptyNote>Finish a few scored reps and your fluency trend appears here.</EmptyNote>
      )}

      {/* Reflex trend */}
      <SectionLabel>SPEAKING REFLEX</SectionLabel>
      {lang.reflexHistory.length >= 3 ? (
        <TrendCard
          values={lang.reflexHistory}
          betterWhen="lower"
          format={(n) => formatReflex(n)}
        />
      ) : (
        <EmptyNote>Your time-to-first-word trend shows up once you have a few reps.</EmptyNote>
      )}

      {/* Naturalness mix */}
      <SectionLabel>NATURALNESS MIX</SectionLabel>
      {natMix.total > 0 ? (
        <NaturalnessMix mix={natMix} />
      ) : (
        <EmptyNote>We&apos;ll break down how natural your reps sound once they&apos;re graded.</EmptyNote>
      )}

      {/* Before / after audio */}
      <SectionLabel>HEAR YOURSELF: THEN VS NOW</SectionLabel>
      {pair ? (
        <View>
          {/* <AppText variant="caption" color={colors.textFaint} style={styles.pairNote}>
            {pair.sameCategory
              ? `${CATEGORY_LABELS[pair.category as PromptCategory] ?? pair.category} · your earliest vs latest`
              : 'Your earliest vs latest recording'}
          </AppText> */}
          {delta != null ? (
            <AppText variant="caption" color={colors.textFaint} style={styles.pairNote}>
              {delta >= 0 ? `Fluency up ${delta} points 📈` : 'Keep going  consistency wins.'}
            </AppText>
          ) : null}
          <ClipCard title="THEN" rep={pair.then} />
          <ClipCard title="NOW" rep={pair.now} accent />
        </View>
      ) : (
        <EmptyNote>Record a couple of reps with audio and you&apos;ll hear yourself improve, side by side.</EmptyNote>
      )}
    </Screen>
  );
}

// Thin alias so this screen's section labels use the shared SectionHeader.
function SectionLabel({ children }: { children: React.ReactNode }) {
  return <SectionHeader>{children}</SectionHeader>;
}

function EmptyNote({ children }: { children: React.ReactNode }) {
  return (
    <AppText variant="caption" color={colors.textFaint}>
      {children}
    </AppText>
  );
}


function TrendCard({
  values,
  betterWhen,
  format,
}: {
  values: number[];
  betterWhen: 'higher' | 'lower';
  format: (n: number) => string;
}) {
  const recent = values.slice(-20);
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const range = max - min || 1;

  const toHeight = (v: number) => {
    const t = (v - min) / range; // 0..1 by raw value
    const norm = betterWhen === 'higher' ? t : 1 - t; // better → taller
    return 0.18 + norm * 0.82; // keep every bar visible
  };

  const half = Math.max(1, Math.floor(recent.length / 2));
  const early = mean(recent.slice(0, half));
  const late = mean(recent.slice(-half));
  const rel = ((betterWhen === 'higher' ? late - early : early - late)) / range;
  const trend =
    rel > 0.05
      ? { text: '▲ improving', color: colors.amber }
      : rel < -0.05
        ? { text: '▼ slipping', color: colors.textMuted }
        : { text: '— steady', color: colors.textMuted };

  return (
    <View style={styles.card}>
      <View style={styles.barsRow}>
        {recent.map((v, i) => (
          <View key={i} style={styles.barTrack}>
            <View
              style={[
                styles.bar,
                {
                  height: `${toHeight(v) * 100}%`,
                  backgroundColor: i === recent.length - 1 ? colors.amber : colors.textFaint,
                },
              ]}
            />
          </View>
        ))}
      </View>
      <View style={styles.trendFoot}>
        <AppText variant="caption" color={colors.textMuted}>
          {format(early)} → {format(late)}
        </AppText>
        <AppText variant="label" color={trend.color}>
          {trend.text}
        </AppText>
      </View>
    </View>
  );
}

function NaturalnessMix({
  mix,
}: {
  mix: { natural: number; a_little_off: number; unnatural: number; total: number };
}) {
  const segments = [
    { key: 'natural', count: mix.natural, color: colors.lime, label: 'natural' },
    { key: 'a_little_off', count: mix.a_little_off, color: colors.coral, label: 'a little off' },
    { key: 'unnatural', count: mix.unnatural, color: colors.textFaint, label: 'off' },
  ];
  return (
    <View style={styles.card}>
      <View style={styles.mixBar}>
        {segments.map((s) =>
          s.count > 0 ? (
            <View key={s.key} style={{ flex: s.count, backgroundColor: s.color }} />
          ) : null
        )}
      </View>
      <View style={styles.legend}>
        {segments.map((s) => (
          <View key={s.key} style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: s.color }]} />
            <AppText variant="caption" color={colors.textMuted}>
              {s.count} {s.label}
            </AppText>
          </View>
        ))}
      </View>
    </View>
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
        <AppText variant="title" color={accent ? colors.amber : colors.text} mono>
          {rep.score ?? '—'}
        </AppText>
      </View>
      <AppText variant="caption" color={colors.textFaint} numberOfLines={2} style={styles.clipPrompt}>
        “{rep.promptText}”
      </AppText>
      <Button
        label={status.playing ? 'Pause' : status.didJustFinish ? 'Replay' : 'Play'}
        icon={status.playing ? 'pause' : status.didJustFinish ? 'rotate-ccw' : 'play'}
        variant="secondary"
        onPress={toggle}
      />
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  intro: {
    marginTop: spacing.xs,
  },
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
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  coachCard: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
  },
  coachItem: {
    paddingVertical: spacing.md,
    gap: spacing.xs,
  },
  coachDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  coachTip: {
    marginTop: 2,
  },
  barsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    height: 68,
    gap: 3,
  },
  barTrack: {
    flex: 1,
    height: '100%',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    borderRadius: 2,
    minHeight: 3,
  },
  trendFoot: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mixBar: {
    flexDirection: 'row',
    height: 16,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  legend: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  pairNote: {
    marginBottom: spacing.xs,
  },
  clip: {
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    ...stickerShadow(colors.borderStrong),
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.md,
    gap: spacing.sm,
  },
  clipAccent: {
    borderLeftWidth: 6,
    borderLeftColor: colors.lime,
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
