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
  TrackSelectionScreen,
} from '../screens';
import type { OnboardingStackParamList } from './types';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

// Mockup flow: Welcome → Enable mic → First scenario → Result → Focus →
// Track ("which sounds more like you") → main app.
export function OnboardingNavigator() {
  const colors = useColors();
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="LanguageSelection" component={LanguageSelectionScreen} />
      <Stack.Screen name="EnableMic" component={EnableMicScreen} />
      <Stack.Screen name="FirstScenario" component={FirstScenarioScreen} />
      <Stack.Screen name="Result" component={ResultScreen} />
      <Stack.Screen name="Focus" component={FocusScreen} />
      <Stack.Screen name="TrackSelection" component={TrackSelectionScreen} />
    </Stack.Navigator>
  );
}
