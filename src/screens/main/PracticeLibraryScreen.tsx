import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, SectionHeader } from '../../components';
import { colors, spacing, useThemedStyles } from '../../theme';
import { PRACTICE_SCENARIOS } from '../../constants/scenarios';
import { logEvent } from '../../services/analytics';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Practice'>,
  NativeStackScreenProps<RootStackParamList>
>;

let styles: ReturnType<typeof makeStyles>;

// A browsable library that surfaces Live Conversation Prep + Evening Review as a
// menu. It is the single scenario picker — tapping a card deep-links straight to
// that scenario's prep (the detail screen no longer re-asks which scenario).
export function PracticeLibraryScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);

  const openPrep = (seed: string, title: string) => {
    logEvent('practice_library_tapped', { section: 'conversation_prep', item: title });
    navigation.navigate('LiveConversationPrep', { scenario: seed });
  };

  const openCustom = () => {
    logEvent('practice_library_tapped', { section: 'conversation_prep', item: 'custom' });
    navigation.navigate('LiveConversationPrep');
  };

  const openReview = () => {
    logEvent('practice_library_tapped', { section: 'evening_review', item: 'curveball' });
    navigation.navigate('EveningReview');
  };

  return (
    <Screen scroll>
      <AppText variant="largeTitle">Practice</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.subtitle}>
        Pick a scenario and rehearse it out loud.
      </AppText>

      <SectionHeader>CONVERSATION PREP</SectionHeader>
      <View style={styles.group}>
        {PRACTICE_SCENARIOS.map((s) => (
          <Card
            key={s.title}
            icon={s.icon}
            title={s.title}
            subtitle={s.description}
            onPress={() => openPrep(s.seed, s.title)}
          />
        ))}
        <Card
          icon="edit-3"
          title="Custom situation"
          subtitle="Describe anything you have coming up — get a cheat sheet."
          onPress={openCustom}
        />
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
    group: {
      gap: spacing.md,
    },
  });
