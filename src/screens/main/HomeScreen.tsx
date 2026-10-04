import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, type CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Icon } from '../../components';
import { entitled, isLongSessionLength, resolveSessionLength } from '../../config/features';
import { colors, fonts, INK, radius, shadows, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { usePressScale } from '../../hooks/usePressScale';
import { isRecapAvailable } from '../../lib/recap';
import { weakCategory } from '../../lib/coaching';
import { homePhrasingMessage, duePhrasings } from '../../lib/phrasingMemory';
import { fetchSessionPrompts, warmCueAudio } from '../../services/dailyPrompts';
import { refreshPhrasings } from '../../services/appBootstrap';
import { pruneOrphanRecordings } from '../../services/audioRetention';
import { logEvent } from '../../services/analytics';
import { PROMPTS_PER_SESSION, type PromptCategory } from '../../constants/prompts';
import { APP_NAME } from '../../constants/brand';
import { useAppStore, type DrillMode, type SessionLength } from '../../store/useAppStore';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Home'>,
  NativeStackScreenProps<RootStackParamList>
>;

// The daily cue is a one-tap Speed Round; the Practice tab holds the rest
// (rehearsal, curveballs).
const PRIMARY_MODE: DrillMode = 'speed_round';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// 3 & 5 are free, direct-tap pills. "Custom" opens the "Go longer today" sheet
// with the longer, Pro-gated options (long/deep/marathon) — tapping a locked
// row opens the Paywall (with feature-specific copy) instead of picking it.
const CUSTOM_OPTIONS: { value: SessionLength; n: number; label: string }[] = [
  { value: 'long', n: 8, label: 'Long set' },
  { value: 'deep', n: 12, label: 'Deep session' },
  { value: 'marathon', n: 20, label: 'Marathon' },
];

let styles: ReturnType<typeof makeStyles>;

export function HomeScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const streak = useAppStore((s) => s.streak);
  const streakFreezes = useAppStore((s) => s.streakFreezes);
  const activeDaysCount = useAppStore((s) => s.activeDays.length);
  const lastRecapSeenDays = useAppStore((s) => s.lastRecapSeenDays);
  const recapReady = isRecapAvailable(activeDaysCount, lastRecapSeenDays);

  const repLog = useAppStore((s) => s.byLang[s.activeLanguage].repLog);
  const weak = useMemo(() => weakCategory(repLog), [repLog]);
  const phrasings = useAppStore((s) => s.phrasings);
  const phrasingLine = useMemo(() => homePhrasingMessage(phrasings), [phrasings]);
  const dueCount = useMemo(() => duePhrasings(phrasings, 99).length, [phrasings]);

  const activeLanguage = useAppStore((s) => s.activeLanguage);
  const rawLength = useAppStore((s) => s.preferredDrillLength);
  const setPreferredDrillLength = useAppStore((s) => s.setPreferredDrillLength);
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const canLongSessions = entitled(isSubscribed, 'long_sessions');
  // Defensive downgrade: if a Pro user picked a "go longer" length and later
  // lapsed, we drop back to Standard for the actual drill (they can re-enable
  // by resubscribing).
  const length: SessionLength = resolveSessionLength(rawLength, isSubscribed);
  const isCustomActive = isLongSessionLength(rawLength);

  const [customSheetOpen, setCustomSheetOpen] = useState(false);

  const onLengthChange = (v: SessionLength) => {
    // Tapping a locked (Pro) length opens the paywall with feature-specific
    // copy instead of switching the preference.
    if (isLongSessionLength(v) && !canLongSessions) {
      setCustomSheetOpen(false);
      navigation.navigate('Paywall', { context: 'long_sessions' });
      return;
    }
    setPreferredDrillLength(v);
    setCustomSheetOpen(false);
  };

  const [loading, setLoading] = useState(false);
  // The cue shown on the card, so "Tap to speak" is instant. Warmed per length.
  const [cue, setCue] = useState<string | null>(null);
  const warmedRef = useRef<Record<string, string[]>>({});
  // Guards a `warm()` fetch racing a length change: only the most recently
  // requested key is allowed to land in `cue` when its fetch resolves.
  const latestKeyRef = useRef('');
  // Blocks a double-tap on "Tap to speak" from pushing DrillSession twice —
  // `loading` alone doesn't cover it, since it only flips true on the (rare)
  // cold-fetch path, not when cues are already warmed. Cleared when Home
  // regains focus (i.e. after returning from the drill).
  const startingRef = useRef(false);
  const { style: tapStyle, onPressIn, onPressOut } = usePressScale();

  // Idle "breathe" pulse on the Tap-to-speak pill (per the Studio spec:
  // `animation: breathe 3.2s ease-in-out infinite`) — was missing entirely, so
  // the pill sat dead-still until pressed. Native-driven scale, composes with
  // usePressScale's own press-scale via the wrapping Animated.View below.
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1600, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1600, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);
  const breatheStyle = {
    transform: [{ scale: breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
  };

  useFocusEffect(
    useCallback(() => {
      startingRef.current = false;
      // Resync the weakness profile from the server after any session (reps,
      // curveballs, phrase drills all write phrasings server-side).
      void refreshPhrasings();
    }, [])
  );

  useEffect(() => {
    pruneOrphanRecordings();
  }, []);

  const total = PROMPTS_PER_SESSION[length];

  // Warm the primary drill's cues for the current length and surface the first
  // one on the card. Re-runs when the length changes.
  const warm = useCallback(() => {
    // Key includes the active language so switching course is a cache miss and
    // the cue card refreshes to the new language immediately (not on next focus).
    const key = `${PRIMARY_MODE}-${length}-${activeLanguage}`;
    latestKeyRef.current = key;
    if (warmedRef.current[key]) {
      setCue(warmedRef.current[key][0] ?? null);
      return;
    }
    fetchSessionPrompts(PRIMARY_MODE, PROMPTS_PER_SESSION[length])
      .then((cues) => {
        warmedRef.current[key] = cues;
        // Drop a stale response if the user has since switched length/language.
        if (latestKeyRef.current === key) setCue(cues[0] ?? null);
      })
      .catch(() => {});
  }, [length, activeLanguage]);

  useEffect(() => {
    warm();
  }, [warm]);

  // Tap-to-speak: use warmed cues (instant) or fetch with a brief loader, warm
  // the premium-voice audio, and go straight into the drill.
  const startPrimary = async () => {
    if (loading || startingRef.current) return;
    startingRef.current = true;
    logEvent('home_card_tapped', { card: PRIMARY_MODE });
    const key = `${PRIMARY_MODE}-${length}-${activeLanguage}`;
    let cues = warmedRef.current[key];
    if (!cues) {
      setLoading(true);
      cues = await fetchSessionPrompts(PRIMARY_MODE, PROMPTS_PER_SESSION[length]);
      setLoading(false);
    }
    delete warmedRef.current[key];
    warmCueAudio(cues);
    navigation.navigate('DrillSession', {
      mode: PRIMARY_MODE,
      sessionLength: length,
      customPrompts: cues,
    });
    warm(); // refill for next time
  };

  // "Work on your weak category" — fetch FRESH, personalized AI cues biased to
  // that category (#8) instead of the small hardcoded seed pool. coachCategory
  // still rides along so the drill/feedback label as that category.
  const startWeakCategory = async (category: PromptCategory) => {
    if (loading || startingRef.current) return;
    startingRef.current = true;
    logEvent('home_card_tapped', { card: 'weak_category' });
    setLoading(true);
    const cues = await fetchSessionPrompts(PRIMARY_MODE, PROMPTS_PER_SESSION[length], category);
    setLoading(false);
    warmCueAudio(cues);
    navigation.navigate('DrillSession', {
      mode: PRIMARY_MODE,
      sessionLength: length,
      coachCategory: category,
      customPrompts: cues,
      sessionSeed: Math.floor(Math.random() * 1e9),
    });
  };

  const today = new Date().toISOString().slice(0, 10);
  const atRisk = streak.current > 0 && streak.lastActiveDate !== today;

  // One contextual nudge at a time (priority order) — restyled as a dashed
  // sticker card, matching the redesign's "keeps slipping" nudge.
  const nudge = recapReady ? (
    <Card
      icon="gift"
      title="Your week in review is ready"
      subtitle="See how far you've come and share it."
      onPress={() => navigation.navigate('Recap')}
      style={styles.nudge}
    />
  ) : atRisk ? (
    <View style={styles.riskBanner}>
      <AppText variant="label" color={colors.onLime}>
        🔥 Don't lose your {streak.current}-day streak
      </AppText>
      <AppText variant="caption" color={colors.onLime}>
        {streakFreezes > 0
          ? `A quick session keeps it alive or a 🧊 freeze covers one missed day (${streakFreezes} left).`
          : 'A quick session today keeps it alive.'}
      </AppText>
    </View>
  ) : dueCount > 0 ? (
    <NudgeCard
      badge="DUE"
      title={`${dueCount} ${dueCount === 1 ? 'phrase' : 'phrases'} to lock in`}
      subtitle="Say each one right to make it stick."
      onPress={() => navigation.navigate('PhraseDrill')}
    />
  ) : weak ? (
    <NudgeCard
      badge={weak.label.slice(0, 2).toUpperCase()}
      title={`Work on ${weak.label.toLowerCase()}`}
      subtitle={`${weak.label} cues have been your trickiest lately.`}
      onPress={() => startWeakCategory(weak.category as PromptCategory)}
    />
  ) : phrasingLine ? (
    <NudgeCard title={phrasingLine} subtitle="We'll work it into today's cues." />
  ) : null;

  return (
    <Screen scroll>
      {/* Brand lockup + streak */}
      <View style={styles.topBar}>
        <View style={styles.logoRow}>
          <View style={styles.logoMark}>
            <Icon name="mic" size={15} color={colors.onLime} />
          </View>
          <AppText variant="heading" style={styles.wordmark}>
            {APP_NAME}
          </AppText>
        </View>
        {/* Course indicator (12c) — replaces the streak pill; opens Language detail. */}
        <Pressable
          onPress={() => navigation.navigate('LanguageDetail')}
          accessibilityRole="button"
          accessibilityLabel={`Course: ${activeLanguage.toUpperCase()}. Manage languages`}
          style={({ pressed }) => [styles.courseChip, pressed && styles.coursePressed]}
        >
          <AppText style={styles.courseChipText}>{activeLanguage.toUpperCase()}</AppText>
        </Pressable>
      </View>


      {/* Hero */}
      <AppText variant="largeTitle" style={styles.hero}>
        Ready when{'\n'}you are.
      </AppText>
      

      {/* Today's cue — lime sticker card */}
      <View style={styles.cueCard}>
        <View style={styles.cueTop}>
          <AppText variant="overline" color={colors.onLime}>
            TODAY'S CUE · 1 OF {total}
          </AppText>
          <View style={styles.cueTag}>
            <AppText variant="caption" color={colors.lime} style={styles.cueTagText}>
              SPEED
            </AppText>
          </View>
        </View>
        {cue ? (
          <AppText variant="title" color={colors.onLime} style={styles.cueText}>
            {cue}
          </AppText>
        ) : (
          <View style={styles.cueLoading}>
            <ActivityIndicator size="small" color={colors.onLime} />
            <AppText variant="body" color={colors.onLime}>
              Getting your cue ready…
            </AppText>
          </View>
        )}
      </View>

      {/* Tap to speak — the one-tap ink pill (idle breathe + press scale) */}
      <Animated.View style={breatheStyle}>
        <AnimatedPressable
          onPress={startPrimary}
          onPressIn={onPressIn}
          onPressOut={onPressOut}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel={loading ? 'Getting your cue ready' : 'Tap to speak'}
          accessibilityState={{ disabled: loading, busy: loading }}
          style={[styles.tapPill, tapStyle]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors.lime} />
          ) : (
            <Icon name="mic" size={22} color={colors.lime} />
          )}
          <AppText variant="heading" color={colors.onAccent}>
            {loading ? 'Getting ready…' : 'Tap to speak'}
          </AppText>
        </AnimatedPressable>
      </Animated.View>

      {/* Length picker: Quick · Standard · Custom (opens "Go longer today") */}
      <View style={styles.lengthTrack}>
        <Pressable
          onPress={() => onLengthChange('quick')}
          accessibilityRole="button"
          accessibilityState={{ selected: length === 'quick' }}
          accessibilityLabel="Quick · 3 cues"
          style={[styles.lengthPill, length === 'quick' && styles.lengthPillActive]}
        >
          <AppText variant="label" color={length === 'quick' ? colors.onLime : colors.textMuted}>
            Quick · 3
          </AppText>
        </Pressable>
        <Pressable
          onPress={() => onLengthChange('standard')}
          accessibilityRole="button"
          accessibilityState={{ selected: length === 'standard' }}
          accessibilityLabel="Standard · 5 cues"
          style={[styles.lengthPill, length === 'standard' && styles.lengthPillActive]}
        >
          <AppText variant="label" color={length === 'standard' ? colors.onLime : colors.textMuted}>
            Standard · 5
          </AppText>
        </Pressable>
        <Pressable
          onPress={() => setCustomSheetOpen(true)}
          accessibilityRole="button"
          accessibilityState={{ selected: isCustomActive }}
          accessibilityLabel={isCustomActive ? `Custom · ${PROMPTS_PER_SESSION[rawLength]} cues` : 'Custom cue count'}
          style={[styles.lengthPill, isCustomActive && styles.lengthPillActive]}
        >
          <AppText variant="label" color={isCustomActive ? colors.onLime : colors.textMuted}>
            {isCustomActive ? `Custom · ${PROMPTS_PER_SESSION[rawLength]}` : 'Custom'}
          </AppText>
        </Pressable>
      </View>

      {nudge ? <View style={styles.nudgeWrap}>{nudge}</View> : null}

      {/* "Go longer today" — the Custom sheet */}
      <Modal
        visible={customSheetOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setCustomSheetOpen(false)}
      >
        <View style={styles.sheetOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setCustomSheetOpen(false)}
            accessibilityRole="button"
            accessibilityLabel="Close"
          />
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <AppText variant="heading" style={styles.sheetTitle}>
              Go longer today
            </AppText>
            <AppText variant="caption" color={colors.textMuted} style={styles.sheetSub}>
              Sets over 5 reps unlock with Pro.
            </AppText>
            <View style={styles.sheetOptions}>
              {CUSTOM_OPTIONS.map((opt) => {
                const active = opt.value === rawLength;
                const locked = !canLongSessions;
                const mins = Math.round((opt.n * 40) / 60);
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => onLengthChange(opt.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={`${opt.label}, ${opt.n} cues${locked ? ' — Pro' : ''}`}
                    style={[styles.sheetRow, active && styles.sheetRowActive]}
                  >
                    <AppText style={styles.sheetRowNum} color={active ? colors.onLime : colors.text}>
                      {opt.n}
                    </AppText>
                    <AppText variant="label" style={styles.sheetRowLabel} color={active ? colors.onLime : colors.text}>
                      {opt.label}
                    </AppText>
                    {locked ? (
                      <View style={styles.proBadge}>
                        <Icon name="lock" size={9} color={colors.lime} />
                        <AppText style={styles.proText}>PRO</AppText>
                      </View>
                    ) : null}
                    <AppText variant="caption" mono color={active ? colors.onLime : colors.textMuted}>
                      {mins} MIN
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

// A dashed sticker nudge with an optional coral badge, matching the redesign's
// bottom-of-home "keeps slipping" card.
function NudgeCard({
  badge,
  title,
  subtitle,
  onPress,
}: {
  badge?: string;
  title: string;
  subtitle?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={styles.nudgeCard}
    >
      {badge ? (
        <View style={styles.nudgeBadge}>
          <AppText variant="label" color={colors.onLime}>
            {badge}
          </AppText>
        </View>
      ) : null}
      <View style={styles.nudgeText}>
        <AppText variant="label">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" color={colors.textFaint} style={styles.nudgeSub}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.md,
    },
    logoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    logoMark: {
      width: 28,
      height: 28,
      borderRadius: radius.sm,
      backgroundColor: colors.lime,
      borderWidth: 2,
      // Fixed ink, not colors.borderStrong: the lime fill never changes with
      // the theme, so its outline shouldn't flip to cream in dark mode either.
      borderColor: INK,
      alignItems: 'center',
      justifyContent: 'center',
    },
    wordmark: { fontFamily: fonts.extrabold },
    // Course indicator chip (12c) — the active language code, top-right.
    courseChip: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md - 2,
      paddingVertical: 6,
    },
    courseChipText: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.4, color: colors.text },
    coursePressed: { opacity: 0.6 },
    hero: { marginTop: spacing.sm },
    heroSub: { marginTop: spacing.xs },
    cueCard: {
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: INK,
      borderRadius: radius.xl,
      padding: spacing.lg,
      marginTop: spacing.lg,
      gap: spacing.sm,
      ...stickerShadow(INK, 5, 5),
    },
    cueTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    cueTag: {
      // Fixed ink chip on the (always-lime) cue card — was colors.borderStrong,
      // which turns cream in dark mode and washes the lime "SPEED" text out.
      backgroundColor: INK,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.sm,
      paddingVertical: 3,
    },
    cueTagText: { fontFamily: fonts.mono, letterSpacing: 0.5 },
    cueText: { color: colors.onLime },
    cueLoading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
    tapPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      backgroundColor: colors.accent,
      borderRadius: radius.pill,
      paddingVertical: spacing.md + 2,
      marginTop: spacing.md,
      ...shadows.lift,
    },
    // Length picker (Quick / Standard / Custom — Custom opens the sheet below).
    lengthTrack: {
      flexDirection: 'row',
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      padding: 3,
      gap: 3,
      marginTop: spacing.md,
    },
    lengthPill: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: spacing.xs + 3,
      borderRadius: radius.pill,
    },
    lengthPillActive: { backgroundColor: colors.lime },
    nudgeWrap: { marginTop: spacing.lg },
    nudge: {},

    // "Go longer today" custom-length sheet.
    sheetOverlay: {
      flex: 1,
      justifyContent: 'flex-end',
      backgroundColor: 'rgba(23,21,18,0.35)',
    },
    sheet: {
      backgroundColor: colors.background,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      borderTopWidth: 2.5,
      borderColor: INK,
      paddingTop: spacing.md,
      paddingHorizontal: spacing.lg,
      paddingBottom: spacing.xl,
    },
    sheetHandle: {
      width: 38,
      height: 4,
      borderRadius: 2,
      backgroundColor: colors.border,
      alignSelf: 'center',
      marginBottom: spacing.md,
    },
    sheetTitle: { fontFamily: fonts.extrabold, fontSize: 18, letterSpacing: -0.4 },
    sheetSub: { marginTop: 3 },
    sheetOptions: { gap: spacing.sm, marginTop: spacing.md },
    sheetRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md - 2,
      borderRadius: radius.lg,
      paddingVertical: spacing.md - 2,
      paddingHorizontal: spacing.md,
      borderWidth: 2,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    sheetRowActive: {
      borderColor: INK,
      backgroundColor: colors.lime,
    },
    sheetRowNum: { fontFamily: fonts.extrabold, fontSize: 20, letterSpacing: -0.6, width: 26 },
    sheetRowLabel: { flex: 1 },
    // PRO pill — fixed ink + lime so it reads on both the surface and lime rows
    // in either theme (design 1a).
    proBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: INK,
      borderRadius: radius.pill,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    proText: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.4, color: colors.lime },

    riskBanner: {
      backgroundColor: colors.coral,
      borderRadius: radius.lg,
      borderWidth: 2,
      borderColor: INK,
      padding: spacing.md,
      gap: spacing.xs,
      ...stickerShadow(INK),
    },
    nudgeCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      borderStyle: 'dashed',
      padding: spacing.md,
    },
    nudgeBadge: {
      width: 36,
      height: 36,
      borderRadius: radius.sm,
      backgroundColor: colors.coral,
      alignItems: 'center',
      justifyContent: 'center',
    },
    nudgeText: { flex: 1 },
    nudgeSub: { marginTop: 1 },
  });
