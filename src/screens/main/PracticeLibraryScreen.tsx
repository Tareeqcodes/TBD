import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { CompositeScreenProps } from '@react-navigation/native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Icon, type IconName } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, typography, useThemedStyles } from '../../theme';
import { logEvent } from '../../services/analytics';
import { entitled } from '../../config/features';
import { useAppStore } from '../../store/useAppStore';
import type { MainTabParamList, RootStackParamList } from '../../navigation/types';

type Props = CompositeScreenProps<
  BottomTabScreenProps<MainTabParamList, 'Practice'>,
  NativeStackScreenProps<RootStackParamList>
>;

// Quiet seed chips that fill the input — the real power is describing your own
// upcoming conversation.
const SEEDS: { label: string; seed: string }[] = [
  { label: 'Interview', seed: 'Job interview' },
  { label: 'Feedback', seed: 'Giving difficult feedback to a coworker' },
  { label: 'Saying no', seed: 'Saying no to a request at work' },
];

let styles: ReturnType<typeof makeStyles>;

// Intent-first practice: describe the real conversation you're nervous about and
// we prep + rehearse THAT. One hero (the input); everything else is a hairline
// row. "No time to write" holds the on-the-spot drills.
export function PracticeLibraryScreen({ navigation }: Props) {
  styles = useThemedStyles(makeStyles);
  const [situation, setSituation] = useState('');
  const seed = situation.trim();
  const streak = useAppStore((s) => s.streak.current);
  const isSubscribed = useAppStore((s) => s.isSubscribed);

  const prep = (text: string, source: string) => {
    const target = text.trim();
    if (!target) return;
    logEvent('practice_library_tapped', { section: 'live_rehearsal', item: source });
    if (entitled(isSubscribed, 'live_rehearsal')) {
      navigation.navigate('LiveRehearsal', { scenario: target });
    } else {
      navigation.navigate('Paywall', { context: 'live_rehearsal' });
    }
  };

  const openReview = () => {
    logEvent('practice_library_tapped', { section: 'evening_review', item: 'curveball' });
    navigation.navigate('EveningReview');
  };

  return (
    <Screen scroll>
      {/* Quiet header */}
      <View style={styles.header}>
        <AppText variant="overline" color={colors.textFaint}>
          PRACTICE
        </AppText>
        <AppText variant="caption" color={colors.textFaint} mono>
          {streak} day streak
        </AppText>
      </View>

      <AppText variant="largeTitle" style={styles.title}>
        What are you{'\n'}rehearsing?
      </AppText>
     

      {/* The one hero: the input card */}
      <View style={styles.card}>
        <TextInput
          value={situation}
          onChangeText={setSituation}
          placeholder="Salary review with my manager on Friday"
          placeholderTextColor={colors.textFaint}
          style={styles.input}
          multiline
          returnKeyType="done"
          onSubmitEditing={() => prep(situation, 'custom')}
          blurOnSubmit
        />
        <View style={styles.divider} />
        <View style={styles.cardRow}>
          <View style={styles.seeds}>
            {SEEDS.map((s) => (
              <Pressable
                key={s.label}
                onPress={() => setSituation(s.seed)}
                accessibilityRole="button"
                accessibilityLabel={`Use example: ${s.label}`}
                style={styles.seed}
              >
                <AppText variant="caption" color={colors.textMuted} style={styles.seedText}>
                  {s.label}
                </AppText>
              </Pressable>
            ))}
          </View>
          <Pressable
            onPress={() => prep(situation, 'custom')}
            disabled={!seed}
            accessibilityRole="button"
            accessibilityLabel="Prep and rehearse"
            style={[styles.submit, !seed && styles.submitDisabled]}
          >
            <Icon name="arrow-right" size={20} color={colors.onLime} />
          </Pressable>
        </View>
      </View>

      {/* On-the-spot drills — hairline rows, no cards. Speed round intentionally
          NOT listed here: Home's Tap-to-speak is the same drill, so duplicating
          it in Practice was just noise. */}
      <AppText variant="overline" color={colors.textFaint} style={styles.sectionLabel}>
        NO TIME TO WRITE
      </AppText>
      <PracticeRow
        icon="zap"
        tone="coral"
        title="Curveballs"
        sub="Surprise questions, no warning."
        onPress={openReview}
      />
    </Screen>
  );
}

function PracticeRow({
  icon,
  tone,
  title,
  sub,
  onPress,
}: {
  icon: IconName;
  tone?: 'coral';
  title: string;
  sub: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={[styles.rowIcon, tone === 'coral' ? styles.rowIconCoral : styles.rowIconNeutral]}>
        <Icon name={icon} size={18} color={tone === 'coral' ? colors.onLime : colors.text} />
      </View>
      <View style={styles.rowText}>
        <AppText variant="heading" style={styles.rowTitle}>
          {title}
        </AppText>
        <AppText variant="caption" color={colors.textMuted}>
          {sub}
        </AppText>
      </View>
      <Icon name="chevron-right" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    title: {
      marginTop: spacing.lg,
    },
    subtitle: {
      marginTop: spacing.sm,
      lineHeight: 22,
      maxWidth: 320,
    },
    // The single stickered element on the screen.
    card: {
      backgroundColor: colors.surface,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      borderRadius: radius.xl,
      padding: spacing.md + 2,
      marginTop: spacing.xl,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    input: {
      ...typography.body,
      fontSize: 17,
      lineHeight: 25,
      color: colors.text,
      minHeight: 52,
      padding: 0,
      textAlignVertical: 'top',
    },
    divider: {
      height: 2,
      backgroundColor: colors.border,
      marginVertical: spacing.md - 2,
    },
    cardRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm + 2,
    },
    seeds: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.xs + 2,
    },
    seed: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.pill,
      paddingHorizontal: spacing.md - 4,
      paddingVertical: spacing.xs + 2,
    },
    seedText: {
      fontFamily: fonts.bold,
    },
    submit: {
      width: 48,
      height: 48,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    submitDisabled: {
      opacity: 0.45,
    },
    sectionLabel: {
      marginTop: spacing.xl,
      marginBottom: spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingVertical: spacing.md,
      borderTopWidth: 2,
      borderTopColor: colors.border,
    },
    rowPressed: {
      opacity: 0.6,
    },
    rowIcon: {
      width: 42,
      height: 42,
      borderRadius: 13,
      alignItems: 'center',
      justifyContent: 'center',
      flex: 0,
    },
    rowIconCoral: {
      backgroundColor: colors.coral,
    },
    rowIconNeutral: {
      backgroundColor: colors.surfaceAlt,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    rowTitle: {
      fontSize: 16,
    },
  });
