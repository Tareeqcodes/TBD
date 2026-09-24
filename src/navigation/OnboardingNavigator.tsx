import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColors } from '../theme';
import {
  WelcomeScreen,
  LanguageSelectionScreen,
  EnableMicScreen,
  FirstScenarioScreen,
  ResultScreen,
  FocusScreen,
} from '../screens';
import type { OnboardingStackParamList } from './types';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

// Redesigned 5-step flow (Track removed, Focus moved after Result):
// Welcome → Language → Enable mic → First scenario → Result → Focus → main app.
export function OnboardingNavigator() {
  const colors = useColors();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: 'fade_from_bottom',
        animationDuration: 260,
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
      <Stack.Screen name="EnableMic" component={EnableMicScreen} />
      <Stack.Screen name="FirstScenario" component={FirstScenarioScreen} />
      <Stack.Screen name="Result" component={ResultScreen} />
      <Stack.Screen name="Focus" component={FocusScreen} />
    </Stack.Navigator>
  );
}
