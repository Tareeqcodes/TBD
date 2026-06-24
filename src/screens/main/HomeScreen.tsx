import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button, Tag } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Home'>,
  NativeStackScreenProps<RootStackParamList>
>;

// Daily Ritual Dashboard (Screen 2). Morning Warm-up is live; Prep + Review
// are built as locked "coming soon" cards so v2 needs no IA rework.
export function HomeScreen({ navigation }: Props) {
  const streak = useAppStore((s) => s.streak);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Tag label="TODAY" />
          <AppText variant="title" style={styles.headerTitle}>
            Your daily ritual
          </AppText>
        </View>
        <View style={styles.streakChip}>
          <AppText variant="heading" color={colors.warning}>
            🔥 {streak.current}
          </AppText>
        </View>
      </View>

      <View style={styles.cards}>
        <Card
          icon="☀️"
          title="Morning Warm-up"
          subtitle="3 Speed Rounds, back to back."
          onPress={() =>
            navigation.navigate('DrillSession', {
              mode: 'speed_round',
              sessionLength: 'quick',
              ritual: true,
            })
          }
        />
        <Card
          icon="🗣️"
          title="Live Conversation Prep"
          subtitle="Cheat sheet for a real meeting or event."
          locked
          onPress={() => navigation.navigate('LiveConversationPrep')}
        />
        <Card
          icon="🌙"
          title="Evening Review"
          subtitle="Practice interrupting & changing the subject."
          locked
          onPress={() => navigation.navigate('EveningReview')}
        />
      </View>

      <View style={styles.adhoc}>
        <AppText variant="label" color={colors.textMuted}>
          Just want to drill?
        </AppText>
        <Button
          label="Ad-hoc practice"
          variant="secondary"
          onPress={() => navigation.navigate('ModePicker')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xl,
  },
  headerText: {
    gap: spacing.sm,
  },
  headerTitle: {
    marginTop: spacing.xs,
  },
  streakChip: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cards: {
    gap: spacing.md,
  },
  adhoc: {
    marginTop: spacing.xl,
    gap: spacing.sm,
  },
});
