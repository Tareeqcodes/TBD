import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { AppText } from './Text';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import type { Milestone } from '../store/useAppStore';

function meta(m: Milestone): { icon: IconName; suffix: string; note: string } {
  if (m.kind === 'naturalness') {
    return {
      icon: 'zap',
      suffix: ' clean reps in a row',
      note: "That's what sounding natural looks like. Keep the run going.",
    };
  }
  return {
    icon: 'award',
    suffix: '-day streak',
    note: 'Showing up is half the battle — and you keep showing up.',
  };
}

/**
 * Celebration for a naturalness or streak milestone. Centered modal with a
 * single dark (primary) dismiss button. Amber is allowed here — this is a
 * genuine achievement moment (unlike the Feedback screen, which stays neutral).
 */
export function MilestoneModal({
  milestone,
  onDismiss,
}: {
  milestone: Milestone | null;
  onDismiss: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const m = milestone ? meta(milestone) : null;
  return (
    <Modal
      visible={!!milestone}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onDismiss}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {milestone && m ? (
            <>
              <View style={styles.iconCircle}>
                <Icon name={m.icon} size={30} color={colors.onLime} />
              </View>
              <AppText variant="title" center style={styles.headline}>
                <AppText variant="title" mono>
                  {milestone.value}
                </AppText>
                {m.suffix}
              </AppText>
              <AppText variant="body" color={colors.textMuted} center style={styles.note}>
                {m.note}
              </AppText>
              <Button label="Keep going" onPress={onDismiss} style={styles.btn} />
            </>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(23,21,18,0.6)',
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      alignSelf: 'stretch',
      maxWidth: 380,
      backgroundColor: colors.surface,
      borderRadius: radius.xl,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      padding: spacing.xl,
      alignItems: 'center',
      gap: spacing.sm,
      ...stickerShadow(colors.borderStrong, 5, 5),
    },
    iconCircle: {
      width: 72,
      height: 72,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xs,
      ...stickerShadow(colors.borderStrong, 4, 4),
    },
    headline: {
      marginTop: spacing.xs,
    },
    note: {
      marginBottom: spacing.md,
    },
    btn: {
      alignSelf: 'stretch',
    },
  });
