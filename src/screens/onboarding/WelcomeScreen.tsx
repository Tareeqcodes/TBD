import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, spacing } from '../../theme';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Welcome'>;

export function WelcomeScreen({ navigation }: Props) {
  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="caption" color={colors.accent}>
          SPEECH-REFLEX GYM
        </AppText>
        <AppText variant="display" style={styles.headline}>
          You already know the words.
        </AppText>
        <AppText variant="title" color={colors.textMuted}>
          Train your mouth to keep up with your brain.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          label="Try one rep — no account needed"
          onPress={() => navigation.navigate('MicPermission')}
        />
        <AppText variant="caption" color={colors.textFaint} center style={styles.fine}>
          One free Speed Round to feel the loop.
        </AppText>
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
  headline: {
    marginTop: spacing.sm,
  },
  footer: {
    gap: spacing.sm,
  },
  fine: {
    marginTop: spacing.xs,
  },
});
