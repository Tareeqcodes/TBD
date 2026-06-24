import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText } from '../../components';
import { colors, radius, spacing } from '../../theme';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'LiveConversationPrep'>;

const SCENARIOS = [
  'Job interview',
  'Small talk at a party',
  'Disagreeing with a boss',
  'Meeting new people',
  'Networking event',
];

// Section 5b. Build the scenario picker UI now; cheat-sheet AI generation is a
// v2 "Coming Soon" so the daily-ritual IA needs no rework later.
export function LiveConversationPrepScreen(_props: Props) {
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <Screen scroll>
      <AppText variant="title">Live Conversation Prep</AppText>
      <AppText variant="body" color={colors.textMuted}>
        Pick what you're walking into. We'll generate custom conversation
        starters and follow-ups.
      </AppText>

      <View style={styles.list}>
        {SCENARIOS.map((s) => {
          const active = selected === s;
          return (
            <Pressable
              key={s}
              onPress={() => setSelected(s)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <AppText variant="label" color={active ? colors.onAccent : colors.text}>
                {s}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.comingSoon}>
        <AppText variant="heading" color={colors.lockedText} center>
          🔒 Cheat sheets are coming soon
        </AppText>
        <AppText variant="caption" color={colors.textFaint} center>
          {selected
            ? `We'll tailor 5 starters + 5 follow-ups for "${selected}".`
            : 'Generation unlocks in a future update.'}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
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
  comingSoon: {
    marginTop: spacing.xxl,
    backgroundColor: colors.locked,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.sm,
  },
});
