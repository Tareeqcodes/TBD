import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing } from '../../theme';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'SessionSummary'>;

// Screen 6. Reps completed, streak update, simple trend. Streak math wires in
// at Build step 7. popToTop returns the user to the dashboard.
export function SessionSummaryScreen({ route, navigation }: Props) {
  const { repsCompleted } = route.params;

  return (
    <Screen center>
      <View style={styles.body}>
        <AppText variant="display" center>
          ✓
        </AppText>
        <AppText variant="title" center>
          Session done
        </AppText>
        <AppText variant="heading" color={colors.textMuted} center>
          {`${repsCompleted} reps · streak +1`}
        </AppText>
        <AppText variant="caption" color={colors.textFaint} center>
          Trend ("hesitation down 2 days in a row") fills in with real data.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          label="Back to dashboard"
          onPress={() => navigation.popToTop()}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.md,
  },
  footer: {
    alignSelf: 'stretch',
  },
});
