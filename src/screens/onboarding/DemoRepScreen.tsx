import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, radius, spacing } from '../../theme';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'DemoRep'>;

// Stub: the live drill loop (prompt → countdown → record → playback) is Build
// step 3. For the nav shell this stands in for the account-less first rep.
export function DemoRepScreen({ navigation }: Props) {
  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="caption" color={colors.accent}>
          YOUR FIRST REP
        </AppText>
        <View style={styles.promptCard}>
          <AppText variant="title" center>
            "What's something you changed your mind about recently?"
          </AppText>
        </View>
        <AppText variant="body" color={colors.textMuted} center>
          3-second countdown, then speak for up to 45 seconds. The live recorder
          drops in next — this is the demo placeholder.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          label="Continue"
          onPress={() => navigation.navigate('Signup')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    gap: spacing.lg,
  },
  promptCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
  },
  footer: {
    alignSelf: 'stretch',
  },
});
