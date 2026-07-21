import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag, Icon } from '../components';
import { colors, radius, shadows, spacing, useThemedStyles } from '../theme';
import { useLiveSession } from '../hooks/useLiveSession';
import { getLivePersona } from '../constants/livePersonas';
import { naturalnessLabel } from '../lib/metrics';
import { logEvent } from '../services/analytics';
import { isLiveConfigured } from '../config/env';
import { useAppStore } from '../store/useAppStore';
import type { Debrief } from '../services/rehearsal';
import type { LivePhase } from '../services/liveSession';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveRehearsal'>;

const mmss = (sec: number): string => {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

// What the live status line reads for each phase.
function phaseLabel(phase: LivePhase, partner: string): string {
  switch (phase) {
    case 'connecting':
      return 'Connecting…';
    case 'partner_speaking':
      return `${partner} is speaking…`;
    case 'listening':
      return 'Your turn';
    case 'user_speaking':
      return 'Listening…';
    case 'thinking':
      return `${partner} is thinking…`;
    case 'error':
      return 'Connection lost';
    default:
      return '';
  }
}

// Rebuilt per theme by the root screen; child components read the current value.
let styles: ReturnType<typeof makeStyles>;

export function LiveRehearsalScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { scenario } = route.params;
  const language = useAppStore((s) => s.activeLanguage);
  const persona = getLivePersona(scenario);

  const { phase, transcript, elapsed, maxDurationSec, error, debrief, start, beginUserTurn, endUserTurn, end } =
    useLiveSession({ scenario, language });

  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [transcript, debrief]);

  useEffect(() => {
    logEvent('rehearsal_started', { scenario, mode: 'live' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // After-call coaching: fold the debrief's naturalness moments into the local
  // phrasing memory so live rehearsals grow the same phrasebook (Progress tab)
  // that solo reps do. moments ({said, issue, better}) match RepIssue exactly.
  // Ref-guarded so it records once even if the debrief object re-renders.
  const recordedRef = useRef(false);
  useEffect(() => {
    if (!debrief || recordedRef.current) return;
    recordedRef.current = true;
    if (debrief.moments.length > 0) {
      useAppStore.getState().recordRepPhrasings(debrief.moments);
    }
    logEvent('rehearsal_completed', {
      scenario,
      naturalness: debrief.naturalness_rating,
      phrasings: debrief.moments.length,
    });
  }, [debrief, scenario]);

  const micActive = phase === 'user_speaking';
  const canTalk = phase === 'listening' || phase === 'user_speaking';
  const remaining = Math.max(0, maxDurationSec - elapsed);
  const nearCap = remaining <= 30;

  const onMicPress = () => {
    if (phase === 'listening') beginUserTurn();
    else if (phase === 'user_speaking') endUserTurn();
  };

  return (
    <Screen>
      <View style={styles.container}>
        {/* Header — who you're talking to + the running clock */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <Tag label={persona.role.toUpperCase()} color={colors.text} />
            <AppText variant="heading" style={styles.partnerName}>
              {persona.name}
            </AppText>
          </View>
          <AppText variant="title" mono color={nearCap ? colors.record : colors.textMuted}>
            {mmss(remaining)}
          </AppText>
        </View>

        {/* Live status line */}
        {!debrief ? (
          <View style={styles.statusRow}>
            <View style={[styles.statusDot, micActive && styles.statusDotLive]} />
            <AppText variant="caption" color={colors.textMuted}>
              {phaseLabel(phase, persona.name)}
            </AppText>
          </View>
        ) : null}

        {/* Demo notice — the mock plays a sample script and can't hear you yet.
            Only real (LiveKit) sessions capture your speech. */}
        {!isLiveConfigured && !debrief ? (
          <View style={styles.demoBanner}>
            <Icon name="info" size={13} color={colors.textMuted} />
            <AppText variant="caption" color={colors.textMuted} style={styles.demoText}>
              Demo — {persona.name} follows a sample script and can't hear you yet. Enable live voice to talk for real.
            </AppText>
          </View>
        ) : null}

        {/* Transcript feed */}
        <ScrollView
          ref={scrollRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {transcript.map((t) => (
            <Bubble key={t.id} speaker={t.speaker} text={t.text} pending={!t.final} />
          ))}

          {phase === 'thinking' && !debrief ? (
            <View style={[styles.bubble, styles.partner]}>
              <AppText variant="body" color={colors.textFaint}>
                …
              </AppText>
            </View>
          ) : null}

          {debrief ? <DebriefView debrief={debrief} /> : null}
        </ScrollView>

        {/* Bottom bar */}
        {debrief ? (
          <View style={styles.bar}>
            <Button label="Done" onPress={() => navigation.goBack()} />
          </View>
        ) : error ? (
          <View style={styles.bar}>
            <Button label="Reconnect" icon="rotate-ccw" onPress={start} />
            <Button label="End call" variant="ghost" onPress={end} />
          </View>
        ) : (
          <View style={styles.bar}>
            <Pressable
              onPress={onMicPress}
              disabled={!canTalk}
              accessibilityRole="button"
              accessibilityLabel={micActive ? 'Stop and send your reply' : 'Tap to speak'}
              accessibilityState={{ disabled: !canTalk }}
              style={[styles.mic, micActive && styles.micRecording, !canTalk && styles.micDisabled]}
            >
              {phase === 'thinking' || phase === 'connecting' ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <View style={styles.micRow}>
                  <Icon name={micActive ? 'square' : 'mic'} size={16} color={colors.onAccent} />
                  <AppText variant="label" color={colors.onAccent}>
                    {micActive ? 'Stop & send' : 'Tap to speak'}
                  </AppText>
                </View>
              )}
            </Pressable>
            <Button
              label="End & get feedback"
              variant="ghost"
              onPress={end}
              disabled={phase === 'connecting'}
            />
          </View>
        )}
      </View>
    </Screen>
  );
}

function Bubble({ speaker, text, pending }: { speaker: 'partner' | 'user'; text: string; pending: boolean }) {
  const isUser = speaker === 'user';
  if (!text) return null;
  return (
    <View style={[styles.bubble, isUser ? styles.user : styles.partner, pending && styles.bubblePending]}>
      <AppText variant="body" color={isUser ? colors.onAccent : colors.text}>
        {text}
      </AppText>
    </View>
  );
}

function DebriefView({ debrief }: { debrief: Debrief }) {
  const nat = naturalnessLabel(debrief.naturalness_rating);
  return (
    <View style={styles.debrief}>
      <Tag label="DEBRIEF" color={colors.text} />
      <AppText variant="title" style={styles.debriefRating}>
        {nat.label}
      </AppText>
      {debrief.summary ? (
        <AppText variant="body" color={colors.textMuted} style={styles.debriefSummary}>
          {debrief.summary}
        </AppText>
      ) : null}

      {debrief.moments.length > 0 ? (
        <View style={styles.moments}>
          <AppText variant="caption" color={colors.textFaint}>
            MOMENTS TO POLISH
          </AppText>
          {debrief.moments.map((m, i) => (
            <View key={i} style={styles.moment}>
              <AppText variant="body">
                <AppText variant="body" color={colors.textFaint} style={styles.said}>
                  "{m.said}"
                </AppText>
                {'  →  '}
                <AppText variant="body" color={colors.text}>
                  "{m.better}"
                </AppText>
              </AppText>
            </View>
          ))}
          <AppText variant="caption" color={colors.textMuted} style={styles.savedNote}>
            Saved to your phrasebook — review them in Progress.
          </AppText>
        </View>
      ) : null}

      {debrief.encouragement ? (
        <View style={styles.encourage}>
          <AppText variant="body">{debrief.encouragement}</AppText>
        </View>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    container: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.md,
    },
    headerText: { gap: spacing.xs },
    partnerName: { marginTop: spacing.xs },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      marginTop: spacing.sm,
    },
    statusDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.textFaint,
    },
    statusDotLive: { backgroundColor: colors.record },
    demoBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.xs,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      marginTop: spacing.sm,
    },
    demoText: { flex: 1 },
    list: { flex: 1, marginTop: spacing.md },
    listContent: { gap: spacing.sm, paddingBottom: spacing.md },
    bubble: {
      maxWidth: '85%',
      borderRadius: radius.lg,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
    },
    partner: {
      alignSelf: 'flex-start',
      backgroundColor: colors.surface,
      ...shadows.card,
    },
    user: {
      alignSelf: 'flex-end',
      backgroundColor: colors.accent,
    },
    bubblePending: { opacity: 0.7 },
    bar: {
      gap: spacing.sm,
      paddingTop: spacing.sm,
    },
    mic: {
      backgroundColor: colors.accent,
      borderRadius: radius.md,
      minHeight: 56,
      alignItems: 'center',
      justifyContent: 'center',
    },
    micRecording: { backgroundColor: colors.record },
    micDisabled: { opacity: 0.5 },
    micRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    debrief: {
      backgroundColor: colors.surface,
      ...shadows.card,
      borderRadius: radius.card,
      padding: spacing.lg,
      gap: spacing.sm,
      marginTop: spacing.md,
    },
    debriefRating: { marginTop: spacing.xs },
    debriefSummary: { lineHeight: 22 },
    moments: { marginTop: spacing.sm, gap: spacing.sm },
    moment: {},
    said: { textDecorationLine: 'line-through' },
    savedNote: { marginTop: spacing.xs },
    encourage: {
      backgroundColor: colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.md,
      marginTop: spacing.sm,
    },
  });
