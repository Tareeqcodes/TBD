import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { fonts, useColors } from '../theme';
import { Icon, type IconName } from '../components';
import { HomeScreen, PracticeLibraryScreen, ProgressScreen, SettingsScreen } from '../screens';
import type { MainTabParamList } from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();

const ICONS: Record<keyof MainTabParamList, IconName> = {
  Home: 'home',
  Practice: 'layers',
  Progress: 'bar-chart-2',
  Settings: 'settings',
};

export function MainTabs() {
  const colors = useColors();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          height: 88,
          paddingTop: 8,
        },
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 11 },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarIcon: ({ color, focused }) => (
          <Icon name={ICONS[route.name]} size={focused ? 23 : 22} color={color} />
        ),
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Practice" component={PracticeLibraryScreen} />
      <Tab.Screen name="Progress" component={ProgressScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}
