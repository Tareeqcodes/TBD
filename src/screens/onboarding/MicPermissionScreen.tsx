import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, spacing } from '../../theme';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'MicPermission'>;

// Stub: real expo-av permission request lands with the drill loop (Build step 3).
export function MicPermissionScreen({ navigation }: Props) {
  return (
    <Screen center>
      <View style={styles.body}>
        <AppText variant="display" center>
          🎙️
        </AppText>
        <AppText variant="title" center>
          We need your microphone
        </AppText>
        <AppText variant="body" color={colors.textMuted} center>
          The whole app is about speaking out loud under a little time pressure.
          We record your reps so you can play them back — nothing leaves your
          device without your say-so.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button
          label="Allow microphone"
          onPress={() => navigation.navigate('DemoRep')}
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
