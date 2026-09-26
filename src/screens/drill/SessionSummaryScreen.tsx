import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, MilestoneModal } from '../../components';
import { colors, fonts, radius, spacing, useThemeScheme, useThemedStyles } from '../../theme';
import { formatReflex } from '../../lib/metrics';
import { ShareCard } from '../../components/ShareCard';
import { shareCard } from '../../lib/share';
import { APP_NAME } from '../../constants/brand';
import {
  useAppStore,
  type DrillMode,
  type SessionOutcome,
  type RepLogEntry,
} from '../../store/useAppStore';
import { normalizePhrase } from '../../lib/phrasingMemory';
import { resolveSessionLength } from '../../config/features';
import { logEvent } from '../../services/analytics';
import { haptics } from '../../lib/haptics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

// Positive delta green — used in-line with the mono numbers. NOT the coral
// "danger" hue; wins want their own quiet green so the eye reads "up".
const DELTA_UP = '#4E7A16';
// The dark green above only reaches ~3.6:1 on the dark ground; lime clears it.

const MODE_LABEL: Record<DrillMode, string> = {
  speed_round: 'SPEED ROUND',
  sentence_completion: 'SENTENCE',
};

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function formatDate(d: Date): string {
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function mean(xs: number[]): number | null {
  if (!xs.length) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

let styles: ReturnType<typeof makeStyles>;

export function SessionSummaryScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { repsCompleted, mode, origin = 'drill' } = route.params;

  // Snapshot the session BEFORE the streak/session math runs, so this render
  // sees the just-completed session's numbers (and can compute deltas against
  // the history that excludes them).
  const snapshot = useMemo(() => {
    const s = useAppStore.getState();
    const lp = s.byLang[s.activeLanguage];
    const scoreH = lp.scoreHistory;
    const reflexH = lp.reflexHistory;
    const sessionReflexes = s.sessionReflexes;
    const sessionScores = s.sessionScores;

    // Deltas: this session's average vs everything before it in history.
    const sessAvgReflex = mean(sessionReflexes);
    const sessAvgScore = mean(sessionScores);
    const priorReflex = mean(reflexH.slice(0, Math.max(0, reflexH.length - sessionReflexes.length)));
    const priorScore = mean(scoreH.slice(0, Math.max(0, scoreH.length - sessionScores.length)));

    // The reps in this session, in order — for the "THE REPS" list.
    const reps = lp.repLog.slice(-repsCompleted);

    // Session duration ≈ time from first rep to now (last rep finished ~now).
    const firstAt = reps.length ? Date.parse(reps[0].createdAt) : Date.now();
    const durationMs = Math.max(0, Date.now() - firstAt);
    const durationMin = Math.max(1, Math.round(durationMs / 60000));

    // "Carry forward" — the most useful phrasing lesson from this session.
    const changes = s.sessionPhrasingChanges;
    const memory = s.phrasings;
    const fixed = [...changes].reverse().find((c) => c.kind === 'fixed');
    let carry: { better: string; leadIn: string; tail: string } | null = null;
    if (fixed) {
      const entry = memory.find((p) => normalizePhrase(p.said) === normalizePhrase(fixed.said));
      if (entry?.natural) {
        carry = { leadIn: 'Say ', better: `"${entry.natural}"`, tail: ' — that landed this session.' };
      }
    }
    if (!carry) {
      const seen = [...changes]
        .filter((c) => c.kind === 'seen')
        .sort((a, b) => b.count - a.count)[0];
      if (seen) {
        const entry = memory.find((p) => normalizePhrase(p.said) === normalizePhrase(seen.said));
        if (entry?.natural) {
          carry = {
            leadIn: 'Try ',
            better: `"${entry.natural}"`,
            tail: ` — "${seen.said}" came up again.`,
          };
        }
      }
    }

    // Was this session's average faster than the user's prior average? Used to
    // set the celebratory headline.
    const beatPrior =
      sessAvgReflex != null && priorReflex != null && sessAvgReflex < priorReflex;

    return {
      sessAvgReflex,
      sessAvgScore,
      priorReflex,
      priorScore,
      reps,
      durationMin,
      carry,
      beatPrior,
      hasScore: sessAvgScore != null,
    };
  }, [repsCompleted]);

  // Apply streak/badges once (idempotent — outcome cached).
  const [outcome, setOutcome] = useState<SessionOutcome | null>(null);
  const [milestoneDismissed, setMilestoneDismissed] = useState(false);
  useEffect(() => {
    const o = useAppStore.getState().registerSessionCompleted();
    setOutcome(o);
    if (o.milestone || o.isStreakBest || o.newBadges.length > 0) haptics.success();
    logEvent('session_completed', {
      reps: repsCompleted,
      avgScore: snapshot.sessAvgScore,
      bestReflexMs: snapshot.sessAvgReflex,
      streak: useAppStore.getState().streak.current,
    });
  }, []);

  const streak = useAppStore((s) => s.streak);

  // Headline — leans on the strongest signal from this session.
  const headline = useMemo(() => {
    if (repsCompleted <= 1) return `One rep,\nin the books.`;
    const word = repsCompleted === 2 ? 'Two' : repsCompleted === 3 ? 'Three' : `${repsCompleted}`;
    if (snapshot.beatPrior) return `${word} reps,\nyour fastest yet.`;
    if (outcome?.isStreakBest) return `${word} reps,\nyour best streak.`;
    if (outcome?.frozen) return `${word} reps —\nstreak saved.`;
    return `${word} reps,\nin the books.`;
  }, [repsCompleted, snapshot.beatPrior, outcome]);

  // Share card — leads with naturalness/reps.
  const cardRef = useRef<View>(null);
  const share = useMemo(() => {
    return {
      eyebrow: `${repsCompleted} reps`,
      value: snapshot.sessAvgReflex != null ? formatReflex(Math.round(snapshot.sessAvgReflex)) : `${repsCompleted}`,
      unit: snapshot.sessAvgReflex != null ? 'avg start' : 'reps done',
      caption: `${streak.current}-day streak 🔥`,
      message: snapshot.beatPrior
        ? `New fastest average on ${APP_NAME} — ${repsCompleted} reps done 🗣️`
        : `${repsCompleted} speaking reps done on ${APP_NAME} 🔥`,
    };
  }, [repsCompleted, snapshot, streak.current]);

  // "Done" and "Run another set" both need to know which flow got us here —
  // Curveballs never goes through DrillSession, and it's reached from
  // Practice, not Home, so both actions must branch on origin rather than
  // assuming the normal drill flow.
  const doneToDashboard = () =>
    navigation.navigate('Main', { screen: origin === 'curveball' ? 'Practice' : 'Home' });

  const runAnother = () => {
    if (origin === 'curveball') {
      // Fresh set: EveningReview re-fetches new curveballs on mount.
      navigation.replace('EveningReview');
      return;
    }
    // Same defensive downgrade as Home: don't let a lapsed subscriber trigger a
    // Pro-length drill from their persisted preference.
    const s = useAppStore.getState();
    const length = resolveSessionLength(s.preferredDrillLength, s.isSubscribed);
    navigation.replace('DrillSession', {
      mode,
      sessionLength: length,
      sessionSeed: Math.floor(Math.random() * 1e9),
    });
  };

  // Streak dots — ink dots up to the cap, then a trailing "N days in a row".
  const DOT_CAP = 7;
  const dotCount = Math.min(streak.current, DOT_CAP);

  return (
    <Screen scroll>
      {/* Header — mode label only (date + duration dropped per feedback) */}
      <View style={styles.header}>
        <AppText style={styles.headerMeta}>
          {MODE_LABEL[mode] ?? 'SESSION'}
        </AppText>
        <Pressable
          onPress={() => shareCard(cardRef, share.message)}
          accessibilityRole="button"
          accessibilityLabel="Share this session"
          hitSlop={8}
        >
          <AppText style={styles.shareLink} color={colors.textMuted}>
            Share
          </AppText>
        </Pressable>
      </View>

      {/* Session complete + headline */}
      <View style={styles.completeRow}>
        <View style={styles.completeDot} />
        <AppText style={styles.completeLabel}>SESSION COMPLETE</AppText>
      </View>
      <AppText style={styles.headline}>{headline}</AppText>

      {/* Two-up stats — hairline rules, big numbers, coloured deltas */}
      <View style={styles.stats}>
        <Stat
          label="AVG START"
          value={snapshot.sessAvgReflex != null ? formatReflex(Math.round(snapshot.sessAvgReflex)) : '—'}
          delta={delta(snapshot.sessAvgReflex, snapshot.priorReflex, { lowerIsBetter: true, format: (ms) => `${(ms / 1000).toFixed(1)}s` })}
        />
        <View style={styles.statDivider} />
        <Stat
          label="AVG FLUENCY"
          value={snapshot.sessAvgScore != null ? `${Math.round(snapshot.sessAvgScore)}` : '—'}
          delta={delta(snapshot.sessAvgScore, snapshot.priorScore, { lowerIsBetter: false, format: (n) => `${Math.round(n)}` })}
          rightCol
        />
      </View>

      {/* The reps */}
      <AppText style={styles.sectionLabel}>THE REPS</AppText>
      <View>
        {snapshot.reps.map((r, i) => (
          <RepRow key={r.id} n={i + 1} rep={r} last={i === snapshot.reps.length - 1} />
        ))}
      </View>

      {/* Carry forward — one lesson worth remembering */}
      {snapshot.carry ? (
        <View style={styles.carry}>
          <AppText style={styles.sectionLabel}>CARRY FORWARD</AppText>
          <AppText style={styles.carryText}>
            {snapshot.carry.leadIn}
            <Text style={styles.carryHit}>{snapshot.carry.better}</Text>
            {snapshot.carry.tail}
          </AppText>
        </View>
      ) : null}

      {/* Streak dots */}
      {streak.current > 0 ? (
        <View style={styles.streakRow}>
          <View style={styles.streakDots}>
            {Array.from({ length: dotCount }).map((_, i) => (
              <View key={i} style={styles.streakDot} />
            ))}
          </View>
          <AppText variant="caption" color={colors.textMuted} style={styles.streakLabel}>
            {streak.current} day{streak.current === 1 ? '' : 's'} in a row
            {outcome?.frozen ? ' · 🧊 freeze saved a day' : ''}
          </AppText>
        </View>
      ) : null}

      {/* Footer */}
      <View style={styles.footer}>
        <Pressable onPress={doneToDashboard} accessibilityRole="button" accessibilityLabel="Done" style={styles.done}>
          <AppText variant="heading" color={colors.onAccent} style={styles.doneLabel}>
            Done
          </AppText>
        </Pressable>
        <Pressable onPress={runAnother} accessibilityRole="button" accessibilityLabel="Run another set" style={styles.runAnother}>
          <AppText variant="label" color={colors.textMuted}>
            Run another set
          </AppText>
        </Pressable>
      </View>

      {/* Offscreen share card */}
      <View style={styles.offscreen} pointerEvents="none">
        <ShareCard
          ref={cardRef}
          eyebrow={share.eyebrow}
          value={share.value}
          unit={share.unit}
          caption={share.caption}
        />
      </View>

      {/* Milestone celebration overlay */}
      <MilestoneModal
        milestone={milestoneDismissed ? null : outcome?.milestone ?? null}
        onDismiss={() => setMilestoneDismissed(true)}
      />
    </Screen>
  );
}

function Stat({
  label,
  value,
  delta: d,
  rightCol,
}: {
  label: string;
  value: string;
  delta: { text: string; up: boolean } | null;
  rightCol?: boolean;
}) {
  const scheme = useThemeScheme();
  return (
    <View style={[styles.statCol, rightCol && styles.statColRight]}>
      <AppText style={styles.statLabel}>{label}</AppText>
      <View style={styles.statValueRow}>
        <AppText style={styles.statValue}>{value}</AppText>
        {d ? (
          <AppText style={[styles.statDelta, { color: d.up ? (scheme === 'dark' ? colors.lime : DELTA_UP) : colors.textFaint }]}>
            {d.text}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

function RepRow({ n, rep, last }: { n: number; rep: RepLogEntry; last: boolean }) {
  return (
    <View style={[styles.repRow, last && styles.repRowLast]}>
      <AppText style={styles.repNum}>{n}</AppText>
      <AppText style={styles.repText} numberOfLines={2}>
        {rep.promptText || '—'}
      </AppText>
      <AppText style={styles.repReflex}>{formatReflex(rep.reflexMs)}</AppText>
    </View>
  );
}

// Delta helper — returns arrow-free short text ("-0.5s" / "+4") and whether
// this delta is a WIN (positive tone).
function delta(
  current: number | null,
  prior: number | null,
  opts: { lowerIsBetter: boolean; format: (n: number) => string }
): { text: string; up: boolean } | null {
  if (current == null || prior == null) return null;
  const diff = current - prior;
  if (Math.abs(diff) < 0.5) return null; // insignificant
  const sign = diff > 0 ? '+' : '−';
  const text = `${sign}${opts.format(Math.abs(diff))}`;
  const up = opts.lowerIsBetter ? diff < 0 : diff > 0;
  return { text, up };
}

const makeStyles = () =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    headerMeta: {
      fontFamily: fonts.monoMedium,
      fontSize: 11,
      letterSpacing: 1.6,
      color: colors.textMuted,
    },
    shareLink: { fontSize: 13.5, fontFamily: fonts.semibold },

    completeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 9,
      marginTop: spacing.xl,
    },
    completeDot: {
      width: 9,
      height: 9,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
    },
    completeLabel: {
      fontFamily: fonts.monoMedium,
      fontSize: 11,
      letterSpacing: 1.6,
      color: colors.textMuted,
    },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 38,
      lineHeight: 44,
      letterSpacing: -1.6,
      color: colors.text,
      marginTop: spacing.sm + 2,
    },

    // Two-up stats — hairline top/bottom + vertical divider.
    stats: {
      flexDirection: 'row',
      marginTop: spacing.xl,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    statCol: { flex: 1, paddingVertical: spacing.md },
    statColRight: { paddingLeft: spacing.lg },
    statDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
    statLabel: {
      fontFamily: fonts.monoMedium,
      fontSize: 10.5,
      letterSpacing: 1.4,
      color: colors.textMuted,
    },
    statValueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 5 },
    statValue: {
      fontFamily: fonts.extrabold,
      fontSize: 34,
      lineHeight: 34,
      letterSpacing: -1.4,
      color: colors.text,
    },
    statDelta: { fontFamily: fonts.bold, fontSize: 13.5 },

    // Section labels.
    sectionLabel: {
      fontFamily: fonts.monoMedium,
      fontSize: 10.5,
      letterSpacing: 1.4,
      color: colors.textMuted,
      marginTop: spacing.lg + 2,
      marginBottom: 10,
    },

    // Rep list — hairline rows.
    repRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      paddingVertical: 11,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    repRowLast: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    repNum: {
      width: 14,
      fontFamily: fonts.monoMedium,
      fontSize: 12,
      color: colors.textMuted,
    },
    repText: {
      flex: 1,
      fontSize: 15.5,
      lineHeight: 20,
      fontFamily: fonts.medium,
      color: colors.text,
    },
    repReflex: { fontFamily: fonts.mono, fontSize: 14, color: colors.text },

    // Carry forward — big line with a lime-highlighted phrase inline.
    carry: {},
    carryText: {
      fontSize: 19,
      lineHeight: 27,
      fontFamily: fonts.semibold,
      color: colors.text,
      marginTop: spacing.xs - 1,
    },
    carryHit: {
      backgroundColor: colors.lime,
      color: colors.onLime,
      fontFamily: fonts.bold,
    },

    // Streak dots.
    streakRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      marginTop: spacing.lg,
    },
    streakDots: { flexDirection: 'row', gap: 4 },
    streakDot: { width: 7, height: 7, borderRadius: radius.pill, backgroundColor: colors.text },
    streakLabel: { fontSize: 13.5, fontFamily: fonts.semibold },

    // Footer.
    footer: {
      marginTop: 'auto',
      paddingTop: spacing.md,
      gap: 10,
    },
    done: {
      backgroundColor: colors.accent,
      borderRadius: 14,
      paddingVertical: 17,
      alignItems: 'center',
    },
    doneLabel: { fontSize: 16.5 },
    runAnother: { alignItems: 'center', paddingVertical: 4 },

    offscreen: { position: 'absolute', top: -10000, left: 0 },
  });
