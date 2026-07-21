import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Card, Chip, SectionHeader } from '../../components';
import { colors, radius, spacing, typography, useThemedStyles } from '../../theme';
import { PRACTICE_SCENARIOS } from '../../constants/scenarios';
import { logEvent } from '../../services/analytics';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Practice'>,
  NativeStackScreenProps<RootStackParamList>
>;

let styles: ReturnType<typeof makeStyles>;

// Intent-first practice: you describe the real conversation you're nervous about
// ("Salary review with my manager on Friday") and we prep + rehearse THAT — not a
// generic category. The old scenario cards live on as example chips that seed the
// input. The free-text prep flow already existed on LiveConversationPrep; this
// makes it the primary surface.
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
      <AppText variant="largeTitle">What are you{'\n'}rehearsing?</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.subtitle}>
        Describe a conversation coming up — get a cheat sheet, then rehearse it out loud.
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

      <SectionHeader>OR START FROM AN EXAMPLE</SectionHeader>
      <View style={styles.chips}>
        {PRACTICE_SCENARIOS.map((s) => (
          <Chip key={s.title} label={s.title} icon={s.icon} onPress={() => setSituation(s.seed)} />
        ))}
      </View>

      <SectionHeader>EVENING REVIEW</SectionHeader>
      <View style={styles.group}>
        <Card
          icon="zap"
          title="Curveball Practice"
          subtitle="Respond to unexpected challenges on the spot."
          onPress={openReview}
        />
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    subtitle: {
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
      marginTop: spacing.lg,
      minHeight: 72,
      textAlignVertical: 'top',
    },
    cta: {
      marginTop: spacing.md,
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    group: {
      gap: spacing.md,
    },
  });
