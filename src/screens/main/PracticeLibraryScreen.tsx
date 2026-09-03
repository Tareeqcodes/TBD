import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Card, Chip, type IconName } from '../../components';
import { colors, radius, spacing, typography, useThemedStyles } from '../../theme';
import { logEvent } from '../../services/analytics';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Practice'>,
  NativeStackScreenProps<RootStackParamList>
>;

// A few evocative starters that seed the input (kept short on purpose — the real
// power is describing your own upcoming conversation).
const EXAMPLES: { label: string; seed: string; icon: IconName }[] = [
  { label: 'Job interview', seed: 'Job interview', icon: 'briefcase' },
  { label: 'Tough feedback', seed: 'Giving difficult feedback to a coworker', icon: 'message-square' },
  { label: 'Meeting the parents', seed: "Meeting my partner's parents", icon: 'users' },
];

let styles: ReturnType<typeof makeStyles>;

// Intent-first practice: describe the real conversation you're nervous about and
// we prep + rehearse THAT. Examples just seed the input; Evening Review is the
// separate on-the-spot curveball drill.
export function PracticeLibraryScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const [situation, setSituation] = useState('');
  const seed = situation.trim();

  const prep = (text: string, source: string) => {
    const target = text.trim();
    if (!target) return;
    logEvent('practice_library_tapped', { section: 'conversation_prep', item: source });
    navigation.navigate('LiveConversationPrep', { scenario: target });
  };

  const openReview = () => {
    logEvent('practice_library_tapped', { section: 'evening_review', item: 'curveball' });
    navigation.navigate('EveningReview');
  };

  return (
    <Screen scroll>
      <AppText variant="largeTitle" style={styles.title}>
        What are you rehearsing?
      </AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.subtitle}>
        Describe a real conversation coming up get a quick cheat sheet, then rehearse it out loud.
      </AppText>

      <TextInput
        value={situation}
        onChangeText={setSituation}
        placeholder="e.g. Salary review with my manager on Friday"
        placeholderTextColor={colors.textFaint}
        style={styles.input}
        multiline
        returnKeyType="done"
        onSubmitEditing={() => prep(situation, 'custom')}
        blurOnSubmit
      />
      <Button
        label="Prep & rehearse"
        icon="arrow-right"
        onPress={() => prep(situation, 'custom')}
        disabled={!seed}
        style={styles.cta}
      />

      <AppText variant="overline" color={colors.textMuted} style={styles.tryLabel}>
        NEED AN IDEA?
      </AppText>
      <View style={styles.chips}>
        {EXAMPLES.map((e) => (
          <Chip key={e.label} label={e.label} icon={e.icon} onPress={() => setSituation(e.seed)} />
        ))}
      </View>

      <View style={styles.divider} />

      <AppText variant="overline" color={colors.textMuted} style={styles.tryLabel}>
        ON-THE-SPOT PRACTICE
      </AppText>
      <Card
        icon="zap"
        title="Curveball Practice"
        subtitle="React to surprise challenges  think on your feet and stay natural under pressure."
        onPress={openReview}
      />
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    title: {
      marginTop: spacing.sm,
    },
    subtitle: {
      marginTop: spacing.xs,
      lineHeight: 22,
    },
    input: {
      ...typography.body,
      color: colors.text,
      backgroundColor: colors.surface,
      borderRadius: radius.card,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      marginTop: spacing.lg,
      minHeight: 84,
      textAlignVertical: 'top',
    },
    cta: {
      marginTop: spacing.md,
    },
    tryLabel: {
      marginTop: spacing.xl,
      marginBottom: spacing.sm,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      marginTop: spacing.xl,
    },
  });
