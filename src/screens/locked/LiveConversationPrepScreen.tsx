import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Tag } from '../../components';
import { colors, radius, spacing, typography, useThemedStyles } from '../../theme';
import { fetchCheatsheet, type Cheatsheet } from '../../services/cheatsheet';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveConversationPrep'>;

const SCENARIOS = [
  'Job interview',
  'Small talk at a party',
  'Disagreeing with a boss',
  'Meeting new people',
  'Networking event',
];

let styles: ReturnType<typeof makeStyles>;

export function LiveConversationPrepScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const [selected, setSelected] = useState<string | null>(null);
  const [custom, setCustom] = useState('');
  const [loading, setLoading] = useState(false);
  const [sheet, setSheet] = useState<Cheatsheet | null>(null);

  const scenario = (custom.trim() || selected || '').trim();

  const build = async () => {
    if (!scenario) return;
    setLoading(true);
    setSheet(null);
    const result = await fetchCheatsheet(scenario);
    setSheet(result);
    setLoading(false);
  };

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
      <AppText variant="title">Live Conversation Prep</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.intro}>
        Pick what you're walking into and get a natural cheat sheet — then rehearse it out loud.
      </AppText>

      <View style={styles.list}>
        {SCENARIOS.map((s) => {
          const active = selected === s && !custom.trim();
          return (
            <Pressable
              key={s}
              onPress={() => {
                setSelected(s);
                setCustom('');
              }}
              style={[styles.chip, active && styles.chipActive]}
            >
              <AppText variant="label" color={active ? colors.onAccent : colors.text}>
                {s}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <TextInput
        value={custom}
        onChangeText={(t) => {
          setCustom(t);
          if (t.trim()) setSelected(null);
        }}
        placeholder="…or describe your own situation"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
      />

      <Button
        label={loading ? 'Building…' : '✨  Build my cheat sheet'}
        onPress={build}
        disabled={!scenario || loading}
        style={styles.buildBtn}
      />
      <Button
        label="🎙  Rehearse with a live coach"
        variant="secondary"
        onPress={() => scenario && navigation.navigate('Rehearsal', { scenario })}
        disabled={!scenario}
        style={styles.coachBtn}
      />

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
          <Button label="🎤  Rehearse these out loud" onPress={rehearse} style={styles.rehearseBtn} />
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

const makeStyles = () => StyleSheet.create({
  intro: { marginTop: spacing.xs },
  list: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  chip: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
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
  coachBtn: { marginTop: spacing.sm },
  loading: { marginTop: spacing.lg, alignItems: 'center' },
  section: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  item: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.md,
  },
  rehearseBtn: { marginTop: spacing.xl },
  rehearseNote: { marginTop: spacing.sm },
});
