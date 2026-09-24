import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, spacing, stickerShadow, useThemedStyles } from '../theme';
import { AppText } from './Text';
import { Icon, type IconName } from './Icon';

interface EmptyStateProps {
  /** A large decorative emoji, OR a Feather icon name (icon wins if both set). */
  emoji?: string;
  icon?: IconName;
  title: string;
  body?: string;
  style?: StyleProp<ViewStyle>;
}

/** Centered "nothing here yet" state, used when a screen/section has no data. */
export function EmptyState({ emoji, icon, title, body, style }: EmptyStateProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={[styles.root, style]}>
      {icon ? (
        <View style={styles.iconTile}>
          <Icon name={icon} size={26} color={colors.onLime} />
        </View>
      ) : emoji ? (
        <AppText variant="display" center>
          {emoji}
        </AppText>
      ) : null}
      <AppText variant="heading" center>
        {title}
      </AppText>
      {body ? (
        <AppText variant="body" color={colors.textMuted} center style={styles.body}>
          {body}
        </AppText>
      ) : null}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    root: {
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.lg,
    },
    iconTile: {
      width: 60,
      height: 60,
      borderRadius: 18,
      backgroundColor: colors.lime,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.xs,
      ...stickerShadow(colors.borderStrong, 3, 3),
    },
    body: {
      maxWidth: 320,
    },
  });
