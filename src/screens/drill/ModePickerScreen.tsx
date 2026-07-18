import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button, SegmentedControl, SectionHeader } from '../../components';
import { spacing, useThemedStyles } from '../../theme';
import type { DrillMode, SessionLength } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ModePicker'>;

const LENGTH_OPTIONS = [
  { label: 'Quick · 3', value: 'quick' as SessionLength },
  { label: 'Standard · 5', value: 'standard' as SessionLength },
];

// Screen 3. Modes are explicitly separate — never blended in one session.
let styles: ReturnType<typeof makeStyles>;

export function ModePickerScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const [mode, setMode] = useState<DrillMode>('speed_round');
  const [length, setLength] = useState<SessionLength>('quick');

  return (
    <Screen>
      <AppText variant="title">Pick your drill</AppText>

      <View style={styles.cards}>
        <Card
          icon="zap"
          title="Speed Round"
          subtitle="Open prompt, speak freely up to 45s. Trains spontaneous output."
          selected={mode === 'speed_round'}
          onPress={() => setMode('speed_round')}
        />
        <Card
          icon="edit-3"
          title="Sentence Completion"
          subtitle="Finish a fragment fast (~20s). Trains chunk-loading & fluency templates."
          selected={mode === 'sentence_completion'}
          onPress={() => setMode('sentence_completion')}
        />
      </View>

      <SectionHeader>SESSION LENGTH</SectionHeader>
      <SegmentedControl options={LENGTH_OPTIONS} value={length} onChange={setLength} />

      <View style={styles.footer}>
        <Button
          label="Start"
          onPress={() =>
            navigation.navigate('DrillSession', {
              mode,
              sessionLength: length,
            })
          }
        />
      </View>
    </Screen>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    cards: {
      gap: spacing.md,
      marginTop: spacing.lg,
    },
    footer: {
      flex: 1,
      justifyContent: 'flex-end',
    },
  });
