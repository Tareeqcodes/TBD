import React from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Stepper } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'EnableMic'>;

// Stub: the real expo-audio permission prompt fires on the first real recording.
let styles: ReturnType<typeof makeStyles>;

export function EnableMicScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  return (
    <Screen>
      <Stepper step={3} total={7} />
      <View style={styles.body}>
        <View style={styles.iconTile}>
          <AppText style={styles.icon}>🎙️</AppText>
        </View>
        <AppText variant="title" center>
          Enable your mic
        </AppText>
        <AppText variant="body" color={colors.textMuted} center style={styles.sub}>
          Speaking is the whole point. Each attempt is recorded so you can play
          it back and hear your progress.
        </AppText>
      </View>

      <Button
        label="Allow microphone"
        onPress={() => navigation.navigate('FirstScenario')}
      />
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  body: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconTile: {
    width: 72,
    height: 72,
    borderRadius: 20,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  icon: {
    fontSize: 32,
  },
  sub: {
    marginTop: spacing.sm,
    maxWidth: 260,
    lineHeight: 22,
  },
});
