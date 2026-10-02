import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon } from '../components';
import { colors, fonts, radius, spacing, useThemedStyles } from '../theme';
import { LANGUAGE_META, accentLabel } from '../constants/languages';
import { useAppStore } from '../store/useAppStore';
import { refreshPhrasings } from '../services/appBootstrap';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SwitchingHandoff'>;

// 13e — a short, reassuring "boot log" while we swap the active language and
// rebuild Home. The real switch is instant; the staging just makes it feel
// substantial and makes clear the old course is paused, not lost.
const STEP_MS = 620;

let styles: ReturnType<typeof makeStyles>;

export function SwitchingHandoffScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const to = route.params.to;
  // Capture the language we're leaving BEFORE we switch.
  const fromRef = useRef(useAppStore.getState().activeLanguage);
  const from = fromRef.current;
  const toAccent = useAppStore((s) => s.byLang[to]?.accent) ?? LANGUAGE_META[to].speech;

  const [step, setStep] = useState(0); // 0..3 — reveals the log lines
  const dot = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Do the real work up front.
    useAppStore.getState().setActiveLanguage(to);
    void refreshPhrasings({ force: true });

    // Breathing dot.
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(dot, { toValue: 1, duration: 600, useNativeDriver: true }),
        Animated.timing(dot, { toValue: 0, duration: 600, useNativeDriver: true }),
      ])
    );
    loop.start();

    // Stage the log, then hand off to Home.
    const timers = [
      setTimeout(() => setStep(1), STEP_MS),
      setTimeout(() => setStep(2), STEP_MS * 2),
      setTimeout(() => setStep(3), STEP_MS * 3),
      // navigate (not replace) so we pop back to the EXISTING Main — no duplicate
      // tab stack — and land on Home, matching the drill/summary return pattern.
      setTimeout(() => navigation.navigate('Main', { screen: 'Home' }), STEP_MS * 4 + 200),
    ];
    return () => {
      loop.stop();
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dotStyle = { opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }) };
  const fromMeta = LANGUAGE_META[from];
  const toMeta = LANGUAGE_META[to];

  const lines = [
    { n: '01', text: `snapshot.${from} ....... ${fromMeta.label.toLowerCase()}`, done: step >= 1 },
    { n: '02', text: `load.${to} ......... ${toMeta.label.toLowerCase()}`, done: step >= 2 },
    { n: '03', text: 'rebuild.home ...........', done: step >= 3 },
  ];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <View style={styles.topRow}>
        <View style={styles.handoffTag}>
          <Animated.View style={[styles.liveDot, dotStyle]} />
          <AppText style={styles.handoffLabel}>HANDOFF</AppText>
        </View>
      </View>

      <View style={styles.codes}>
        <View>
          <AppText style={[styles.codeFrom]}>{fromMeta.short}</AppText>
          <AppText style={styles.codeMetaMuted}>PAUSED · SAFE</AppText>
        </View>
        <View style={styles.arrow}>
          <Icon name="arrow-right" size={28} color={colors.text} />
        </View>
        <View>
          <AppText style={styles.codeTo}>{toMeta.short}</AppText>
          <View style={styles.wakingRow}>
            <Animated.View style={[styles.liveDotSm, dotStyle]} />
            <AppText style={styles.codeMeta}>WAKING · {accentLabel(to, toAccent)}</AppText>
          </View>
        </View>
      </View>

      <AppText style={styles.headline}>Opening{'\n'}{toMeta.native}.</AppText>
      <AppText style={styles.sub}>
        Your {fromMeta.label} streak, cues and phrasebook stay exactly where you left them.
      </AppText>

      <View style={styles.log}>
        {lines.map((l) => (
          <View key={l.n} style={styles.logRow}>
            <AppText style={styles.logNum}>{l.n}</AppText>
            <AppText style={styles.logText}>{l.text}</AppText>
            {l.done ? (
              <Icon name="check" size={12} color={colors.text} />
            ) : (
              <AppText style={styles.logPending}>…</AppText>
            )}
          </View>
        ))}
      </View>
    </SafeAreaView>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg },
    topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    handoffTag: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    liveDot: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: colors.lime },
    liveDotSm: { width: 5, height: 5, borderRadius: radius.pill, backgroundColor: colors.lime },
    handoffLabel: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 2, color: colors.text },

    codes: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.lg, marginTop: spacing.xl + 8 },
    codeFrom: { fontFamily: fonts.extrabold, fontSize: 64, lineHeight: 56, letterSpacing: -3, color: colors.textFaint },
    codeTo: { fontFamily: fonts.extrabold, fontSize: 96, lineHeight: 84, letterSpacing: -5, color: colors.text },
    arrow: { marginBottom: spacing.md },
    codeMetaMuted: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.6, color: colors.textFaint, marginTop: spacing.sm },
    codeMeta: { fontFamily: fonts.mono, fontSize: 10.5, letterSpacing: 1.6, color: colors.text },
    wakingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.sm },

    headline: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 34, letterSpacing: -1.1, color: colors.text, marginTop: spacing.xl + 6 },
    sub: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.textMuted, marginTop: spacing.sm, maxWidth: 320 },

    log: {
      marginTop: spacing.xl,
      paddingVertical: spacing.md,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: colors.border,
      gap: spacing.sm + 2,
    },
    logRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    logNum: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 1, color: colors.textFaint },
    logText: { flex: 1, fontFamily: fonts.mono, fontSize: 12, letterSpacing: 0.3, color: colors.text },
    logPending: { fontFamily: fonts.mono, fontSize: 12, color: colors.textFaint },
  });
