import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Card, Button } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import type { DrillMode, SessionLength } from '../../store/useAppStore';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'ModePicker'>;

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
          onPress={() => setMode('speed_round')}
          style={mode === 'speed_round' ? styles.selected : undefined}
        />
        <Card
          icon="edit-3"
          title="Sentence Completion"
          subtitle="Finish a fragment fast (~20s). Trains chunk-loading & fluency templates."
          onPress={() => setMode('sentence_completion')}
          style={mode === 'sentence_completion' ? styles.selected : undefined}
        />
      </View>

      <AppText variant="label" color={colors.textMuted} style={styles.lengthLabel}>
        SESSION LENGTH
      </AppText>
      <View style={styles.segment}>
        {(['quick', 'standard'] as SessionLength[]).map((l) => {
          const active = length === l;
          return (
            <Pressable
              key={l}
              onPress={() => setLength(l)}
              style={[styles.segmentItem, active && styles.segmentItemActive]}
            >
              <AppText variant="label" color={active ? colors.onAccent : colors.textMuted}>
                {l === 'quick' ? 'Quick · 3' : 'Standard · 5'}
              </AppText>
            </Pressable>
          );
        })}
      </View>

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

const makeStyles = () => StyleSheet.create({
  cards: {
    gap: spacing.md,
    marginTop: spacing.lg,
  },
  selected: {
    borderColor: colors.accent,
  },
  lengthLabel: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.xs,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentItem: {
    flex: 1,
    paddingVertical: spacing.md,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  segmentItemActive: {
    backgroundColor: colors.accent,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
