import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Button, Stepper } from '../../components';
import { colors, radius, spacing, useThemedStyles } from '../../theme';
import { useAppStore, type Focus } from '../../store/useAppStore';
import type { OnboardingStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<OnboardingStackParamList, 'Focus'>;

const OPTIONS: { key: Focus; icon: string; title: string; sub: string }[] = [
  { key: 'everyday', icon: '💬', title: 'Everyday conversation', sub: 'Small talk, ordering, asking for help' },
  { key: 'work', icon: '💼', title: 'Work & interviews', sub: 'Meetings, calls, explaining your work' },
  { key: 'travel', icon: '✈️', title: 'Travel', sub: 'Airports, hotels, getting around' },
];

let styles: ReturnType<typeof makeStyles>;

export function FocusScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const setFocus = useAppStore((s) => s.setFocus);
  const [selected, setSelected] = useState<Focus | null>(null);

  const proceed = () => {
    if (selected) setFocus(selected);
    navigation.navigate('TrackSelection');
  };

  return (
    <Screen>
      <Stepper step={6} total={7} style={styles.stepper} />
      <AppText variant="title">What's your focus?</AppText>
      <AppText variant="body" color={colors.textMuted} style={styles.sub}>
        We'll choose scenarios to match. Change it anytime.
      </AppText>

      <View style={styles.list}>
        {OPTIONS.map((o) => {
          const active = selected === o.key;
          return (
            <Pressable
              key={o.key}
              onPress={() => setSelected(o.key)}
              style={[styles.row, active && styles.rowActive]}
            >
              <View style={styles.iconTile}>
                <AppText style={styles.icon}>{o.icon}</AppText>
              </View>
              <View style={styles.rowText}>
                <AppText variant="label">{o.title}</AppText>
                <AppText variant="caption" color={colors.textMuted}>
                  {o.sub}
                </AppText>
              </View>
              <AppText variant="body" color={active ? colors.accent : colors.textFaint}>
                {active ? '✓' : '›'}
              </AppText>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.footer}>
        <Button label="Start practicing" icon="check" onPress={proceed} disabled={!selected} />
      </View>
    </Screen>
  );
}

const makeStyles = () => StyleSheet.create({
  stepper: { marginBottom: spacing.md },
  sub: {
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  list: {
    gap: spacing.sm + 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: 11,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    fontSize: 20,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  footer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
});
