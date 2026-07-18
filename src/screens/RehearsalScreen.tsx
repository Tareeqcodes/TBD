import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { Screen, AppText, Button, Tag, Icon } from '../components';
import { colors, radius, spacing, useThemedStyles } from '../theme';
import { naturalnessLabel } from '../lib/metrics';
import { useAppStore } from '../store/useAppStore';
import { speechTag } from '../constants/languages';
import { logEvent } from '../services/analytics';
import {
  openingLine,
  converseTurn,
  debriefConversation,
  type ConvTurn,
  type Debrief,
} from '../services/rehearsal';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Rehearsal'>;

const MAX_TURNS = 5;

interface Msg {
  id: string;
  kind: 'partner' | 'user' | 'coach';
  text: string;
  better?: string;
}

type Phase = 'opening' | 'idle' | 'recording' | 'thinking' | 'done';

const toneColor = (tone: 'success' | 'warning' | 'danger') =>
  tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.record;

// Rebuilt per theme by the root screen; child components read the current value.
let styles: ReturnType<typeof makeStyles>;

export function RehearsalScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const { scenario } = route.params;
  const ttsEnabled = useAppStore((s) => s.ttsEnabled);
  const activeLanguage = useAppStore((s) => s.activeLanguage);

  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const scrollRef = useRef<ScrollView>(null);

  const [messages, setMessages] = useState<Msg[]>([]);
  const [phase, setPhase] = useState<Phase>('opening');
  const [debrief, setDebrief] = useState<Debrief | null>(null);

  const historyRef = useRef<ConvTurn[]>([]);
  const userLinesRef = useRef<string[]>([]);
  const turnRef = useRef(0);

  const speak = (text: string) => {
    if (!ttsEnabled || !text) return;
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => {});
    Speech.stop();
    Speech.speak(text, { rate: 0.98, language: speechTag(activeLanguage) });
  };

  const addMsg = (m: Msg) => setMessages((prev) => [...prev, m]);
  const uid = () => `${Date.now()}-${Math.round(Math.random() * 1e6)}`;

  // Opening line on mount.
  useEffect(() => {
    let cancelled = false;
    logEvent('rehearsal_started', { scenario });
    (async () => {
      const line = await openingLine(scenario);
      if (cancelled) return;
      historyRef.current.push({ role: 'partner', text: line });
      addMsg({ id: uid(), kind: 'partner', text: line });
      speak(line);
      setPhase('idle');
    })();
    return () => {
      cancelled = true;
      Speech.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, [messages, debrief]);

  const startRecording = async () => {
    const { granted } = await requestRecordingPermissionsAsync();
    if (!granted) {
      addMsg({ id: uid(), kind: 'coach', text: 'Microphone is off — enable it in Settings to reply.' });
      return;
    }
    Speech.stop();
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    try {
      await recorder.prepareToRecordAsync();
    } catch {
      // proceed; record() will surface failure
    }
    recorder.record();
    setPhase('recording');
  };

  const stopAndSend = async () => {
    setPhase('thinking');
    let uri: string | null = null;
    try {
      await recorder.stop();
      uri = recorder.uri ?? null;
    } catch {
      uri = recorder.uri ?? null;
    }
    if (!uri) {
      setPhase('idle');
      return;
    }

    const result = await converseTurn({ scenario, history: historyRef.current, audioUri: uri });

    if (result.user_transcript) {
      addMsg({ id: uid(), kind: 'user', text: result.user_transcript });
      historyRef.current.push({ role: 'user', text: result.user_transcript });
      userLinesRef.current.push(result.user_transcript);
    }
    if (result.coach_note) {
      addMsg({ id: uid(), kind: 'coach', text: result.coach_note, better: result.better });
    }
    if (result.reply) {
      addMsg({ id: uid(), kind: 'partner', text: result.reply });
      historyRef.current.push({ role: 'partner', text: result.reply });
      speak(result.reply);
    }

    turnRef.current += 1;
    if (result.done || turnRef.current >= MAX_TURNS) {
      await endConversation();
    } else {
      setPhase('idle');
    }
  };

  const endConversation = async () => {
    Speech.stop();
    setPhase('thinking');
    const d = await debriefConversation(scenario, userLinesRef.current);
    setDebrief(d);
    setPhase('done');
  };

  const onMicPress = () => {
    if (phase === 'idle') startRecording();
    else if (phase === 'recording') stopAndSend();
  };

  return (
    <Screen>
      <View style={styles.container}>
        <Tag label={`🎭 ${scenario.toUpperCase()}`} color={colors.text} />

        <ScrollView
          ref={scrollRef}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((m) => (
            <Bubble key={m.id} msg={m} />
          ))}

          {(phase === 'opening' || phase === 'thinking') && !debrief ? (
            <View style={[styles.bubble, styles.partner]}>
              <AppText variant="body" color={colors.textFaint}>
                …
              </AppText>
            </View>
          ) : null}

          {debrief ? <DebriefCard debrief={debrief} /> : null}
        </ScrollView>

        {/* Bottom bar */}
        {debrief ? (
          <View style={styles.bar}>
            <Button label="Done" onPress={() => navigation.goBack()} />
          </View>
        ) : (
          <View style={styles.bar}>
            <Pressable
              onPress={onMicPress}
              disabled={phase === 'thinking' || phase === 'opening'}
              accessibilityRole="button"
              accessibilityLabel={phase === 'recording' ? 'Stop and send your reply' : 'Tap to reply'}
              accessibilityState={{ disabled: phase === 'thinking' || phase === 'opening' }}
              style={[
                styles.mic,
                phase === 'recording' && styles.micRecording,
                (phase === 'thinking' || phase === 'opening') && styles.micDisabled,
              ]}
            >
              {phase === 'thinking' ? (
                <ActivityIndicator color={colors.onAccent} />
              ) : (
                <View style={styles.micRow}>
                  <Icon name={phase === 'recording' ? 'square' : 'mic'} size={16} color={colors.onAccent} />
                  <AppText variant="label" color={colors.onAccent}>
                    {phase === 'recording' ? 'Stop & send' : 'Tap to reply'}
                  </AppText>
                </View>
              )}
            </Pressable>
            <Button
              label="End & get feedback"
              variant="ghost"
              onPress={endConversation}
              disabled={phase === 'thinking' || phase === 'opening'}
            />
          </View>
        )}
      </View>
    </Screen>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  if (msg.kind === 'coach') {
    return (
      <View style={styles.coach}>
        <AppText variant="label" color={colors.accent}>
          💡 Coach
        </AppText>
        <AppText variant="body" style={styles.coachText}>
          {msg.text}
        </AppText>
        {msg.better ? (
          <AppText variant="body" color={colors.success} style={styles.coachBetter}>
            Try: "{msg.better}"
          </AppText>
        ) : null}
      </View>
    );
  }
  const isUser = msg.kind === 'user';
  return (
    <View style={[styles.bubble, isUser ? styles.user : styles.partner]}>
      <AppText variant="body" color={isUser ? colors.onAccent : colors.text}>
        {msg.text}
      </AppText>
    </View>
  );
}

function DebriefCard({ debrief }: { debrief: Debrief }) {
  const nat = naturalnessLabel(debrief.naturalness_rating);
  return (
    <View style={styles.debrief}>
      <Tag label="DEBRIEF" color={colors.text} />
      <AppText variant="title" color={toneColor(nat.tone)} style={styles.debriefRating}>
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
                <AppText variant="body" color={colors.record}>"{m.said}"</AppText>
                {'  →  '}
                <AppText variant="body" color={colors.success}>"{m.better}"</AppText>
              </AppText>
            </View>
          ))}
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

const makeStyles = () => StyleSheet.create({
  container: { flex: 1 },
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
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  user: {
    alignSelf: 'flex-end',
    backgroundColor: colors.accent,
  },
  coach: {
    alignSelf: 'stretch',
    backgroundColor: colors.accentSoft,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  coachText: { marginTop: spacing.xs },
  coachBetter: { marginTop: spacing.xs },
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
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  debriefRating: { marginTop: spacing.xs },
  debriefSummary: { lineHeight: 22 },
  moments: { marginTop: spacing.sm, gap: spacing.sm },
  moment: {},
  encourage: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
});
