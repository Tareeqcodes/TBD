import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { AppText, Icon, type IconName } from '../components';
import { colors, fonts, radius, spacing, useThemedStyles } from '../theme';

const ICONS: Record<string, IconName> = {
  Home: 'home',
  Practice: 'layers',
  Progress: 'bar-chart-2',
  Settings: 'settings',
};

const LABELS: Record<string, string> = {
  Home: 'Home',
  Practice: 'Practice',
  Progress: 'Phrasebook',
  Settings: 'Settings',
};

/**
 * Studio bottom tab bar (per the redesign): quiet — a hairline top border, no
 * fill/pill, ink for the active tab and muted for the rest, and a small lime dot
 * marking the active tab. The tab bar isn't the loudest thing on the screen.
 */
export function StudioTabBar({ state, navigation }: BottomTabBarProps) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, spacing.sm) }]}>
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const label = LABELS[route.name] ?? route.name;
        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
        };
        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            style={styles.item}
          >
            {focused ? <View style={styles.dot} /> : null}
            <Icon
              name={ICONS[route.name] ?? 'circle'}
              size={21}
              color={focused ? colors.text : colors.textFaint}
            />
            <AppText
              variant="caption"
              color={focused ? colors.text : colors.textFaint}
              style={focused ? styles.labelActive : styles.label}
            >
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderTopWidth: 2,
      borderTopColor: colors.border,
      paddingTop: spacing.sm + 2,
      paddingHorizontal: spacing.sm,
    },
    item: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingTop: 6, // room for the dot above
    },
    dot: {
      position: 'absolute',
      top: -6,
      width: 6,
      height: 6,
      borderRadius: radius.pill,
      backgroundColor: colors.lime,
      borderWidth: 1.5,
      borderColor: colors.borderStrong,
    },
    label: {
      fontFamily: fonts.bold,
      fontSize: 11,
    },
    labelActive: {
      fontFamily: fonts.extrabold,
      fontSize: 11,
    },
  });
