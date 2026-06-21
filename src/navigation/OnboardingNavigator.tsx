import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from '../theme';
import {
  WelcomeScreen,
  MicPermissionScreen,
  DemoRepScreen,
  SignupScreen,
  TrackSelectionScreen,
  BaselineDiagnosticScreen,
} from '../screens';
import type { OnboardingStackParamList } from './types';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

// First-run flow: demo rep BEFORE signup, track selection AFTER (Section 5d).
export function OnboardingNavigator() {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="MicPermission" component={MicPermissionScreen} />
      <Stack.Screen name="DemoRep" component={DemoRepScreen} />
      <Stack.Screen name="Signup" component={SignupScreen} />
      <Stack.Screen name="TrackSelection" component={TrackSelectionScreen} />
      <Stack.Screen
        name="BaselineDiagnostic"
        component={BaselineDiagnosticScreen}
      />
    </Stack.Navigator>
  );
}
