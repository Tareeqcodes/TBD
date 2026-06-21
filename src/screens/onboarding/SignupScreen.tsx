import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button } from '../../components';
import { colors, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Signup'>;

// Stub: Appwrite auth wires in at Build step 2. Here we just flip the flag and
// (later) attach the locally-stored demo rep to the new account.
export function SignupScreen({ navigation }: Props) {
  const setSignedIn = useAppStore((s) => s.setSignedIn);

  const onCreateAccount = () => {
    setSignedIn(true);
    navigation.navigate('TrackSelection');
  };

  return (
    <Screen>
      <View style={styles.body}>
        <AppText variant="title">Save your streak</AppText>
        <AppText variant="body" color={colors.textMuted}>
          Nice — that's rep one. Create an account to keep it, and to keep
          practicing tomorrow.
        </AppText>
      </View>

      <View style={styles.footer}>
        <Button label="Create account" onPress={onCreateAccount} />
        <Button
          label="Maybe later"
          variant="ghost"
          onPress={onCreateAccount}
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
    gap: spacing.sm,
  },
});
