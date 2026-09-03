import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, shadows, spacing, typography, useThemedStyles } from '../../theme';
import { fetchCheatsheet, type Cheatsheet } from '../../services/cheatsheet';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveConversationPrep'>;

// Real-time live call (LiveKit) is hidden for v1 — it needs an always-on agent
// worker that isn't hosted yet (without it, a call joins an empty room). Flip to
// true once the worker is deployed. The turn-based "Rehearse" below works today.
const LIVE_CALL_ENABLED = false;

let styles: ReturnType<typeof makeStyles>;

// Focused prep detail. Reached from the Practice library with a preset scenario
// (auto-builds its cheat sheet), or with no scenario for the "Custom situation"
// path (a single text field). The scenario picker lives in the library now, so
// there's no second menu here.
export function LiveConversationPrepScreen({ route, navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const presetScenario = route.params?.scenario ?? null;
  const isSubscribed = useAppStore((s) => s.isSubscribed);
  const [custom, setCustom] = useState('');
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Cheatsheet | null>(null);

  const scenario = (presetScenario ?? custom).trim();

  const build = async (target: string) => {
    const seed = target.trim();
    if (!seed) return;
    setLoading(true);
    setSheet(null);
    const result = await fetchCheatsheet(seed);
    setSheet(result);
    setLoading(false);
  };

  // Preset scenario deep-linked from the library → build its cheat sheet right
  // away. Re-runs if the scenario param changes (a different card was tapped).
  useEffect(() => {
    if (presetScenario) build(presetScenario);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetScenario]);

  const rehearse = () => {
    if (!sheet) return;
    const prompts = [...sheet.starters, ...sheet.followups].slice(0, 6);
    navigation.navigate('DrillSession', {
      mode: 'speed_round',
      sessionLength: 'standard',
      customPrompts: prompts,
    });
  };

  return (
    <Screen scroll>
      <AppText variant="title">Conversation Prep</AppText>

      {presetScenario ? (
        <View style={styles.scenarioHead}>
          <Tag label="PREPPING FOR" color={colors.text} />
          <AppText variant="heading" style={styles.scenarioName}>
            {presetScenario}
          </AppText>
        </View>
      ) : (
        <>
          <AppText variant="body" color={colors.textMuted} style={styles.intro}>
            Describe what you're walking into and get a natural cheat sheet  then rehearse it
            out loud.
          </AppText>
          <TextInput
            value={custom}
            onChangeText={setCustom}
            placeholder="e.g. Meeting my partner's parents"
            placeholderTextColor={colors.textFaint}
            style={styles.input}
          />
          <Button
            label={loading ? 'Building…' : 'Build my cheat sheet'}
            icon={loading ? undefined : 'zap'}
            loading={loading}
            onPress={() => build(scenario)}
            disabled={!scenario}
            style={styles.buildBtn}
          />
        </>
      )}

      {LIVE_CALL_ENABLED && scenario && entitled(isSubscribed, 'live_rehearsal') ? (
        <Button
          label="Start live call (beta)"
          icon="phone-call"
          onPress={() => navigation.navigate('LiveRehearsal', { scenario })}
          style={styles.coachBtn}
        />
      ) : null}

      {scenario ? (
        <Button
          label="Rehearse this conversation"
          icon="mic"
          variant="secondary"
          onPress={() => navigation.navigate('Rehearsal', { scenario })}
          style={styles.coachBtn}
        />
      ) : null}

      {loading ? (
        <View style={styles.loading}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : null}

      {sheet ? (
        <View>
          <Section title="CONVERSATION STARTERS" items={sheet.starters} />
          <Section title="FOLLOW-UP QUESTIONS" items={sheet.followups} />
          <Section title="HANDY PHRASES" items={sheet.phrases} />
          <Button label="Rehearse these out loud" icon="mic" onPress={rehearse} style={styles.rehearseBtn} />
          <AppText variant="caption" color={colors.textFaint} center style={styles.rehearseNote}>
            Practice saying them and get naturalness feedback.
          </AppText>
        </View>
      ) : null}
    </Screen>
  );
}

function Section({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <View style={styles.section}>
      <Tag label={title} color={colors.text} />
      {items.map((it, i) => (
        <View key={i} style={styles.item}>
          <AppText variant="body">{it}</AppText>
        </View>
      ))}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    intro: { marginTop: spacing.xs },
    scenarioHead: {
      marginTop: spacing.md,
      gap: spacing.sm,
    },
    scenarioName: {
      marginTop: spacing.xs,
    },
    input: {
      ...typography.body,
      color: colors.text,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      marginTop: spacing.md,
    },
    buildBtn: { marginTop: spacing.md },
    coachBtn: { marginTop: spacing.md },
    loading: { marginTop: spacing.lg, alignItems: 'center' },
    section: {
      marginTop: spacing.lg,
      gap: spacing.sm,
    },
    item: {
      backgroundColor: colors.surface,
      ...shadows.card,
      borderRadius: radius.card,
      padding: spacing.md,
    },
    rehearseBtn: { marginTop: spacing.xl },
    rehearseNote: { marginTop: spacing.sm },
  });
