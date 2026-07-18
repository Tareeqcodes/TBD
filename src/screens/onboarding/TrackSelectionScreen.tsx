import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Stepper } from '../../components';
import { colors, spacing, useThemedStyles } from '../../theme';
import { useAppStore, type Track } from '../../store/useAppStore';
import { logEvent } from '../../services/analytics';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'TrackSelection'>;

// Same engine, different framing. This flag only tunes microcopy tone later.
let styles: ReturnType<typeof makeStyles>;

export function TrackSelectionScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const setTrack = useAppStore((s) => s.setTrack);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);

  const choose = (track: Track) => {
    setTrack(track);
    logEvent('onboarding_completed', { track });
    completeOnboarding(); // → swaps Root navigator to the main tabs
  };

  return (
    <Screen>
      <Stepper step={7} total={7} style={styles.stepper} />
      <View style={styles.header}>
        <AppText variant="title">Which sounds more like you?</AppText>
        <AppText variant="body" color={colors.textMuted}>
          We'll adjust how the app talks to you. The drills are identical.
        </AppText>
      </View>

      <View style={styles.cards}>
        <Card
          icon="globe"
          title="Fluent, but I freeze"
          subtitle="I understand and write fine, but speaking lags behind my thoughts."
          onPress={() => choose('fluent')}
        />
        <Card
          icon="wind"
          title="I freeze under pressure"
          subtitle="I know what to say, but live social pressure jams the words."
          onPress={() => choose('anxiety')}
        />
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  stepper: { marginBottom: spacing.md },
  header: {
    gap: spacing.sm,
    marginBottom: spacing.xl,
  },
  cards: {
    gap: spacing.md,
  },
});
