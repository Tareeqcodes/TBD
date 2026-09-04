import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColors } from '../theme';
import { useAppStore } from '../store/useAppStore';
import { OnboardingNavigator } from './OnboardingNavigator';
import { MainTabs } from './MainTabs';
import {
  DrillSessionScreen,
  FeedbackScreen,
  SessionSummaryScreen,
  LiveConversationPrepScreen,
  EveningReviewScreen,
  RecapScreen,
  RehearsalScreen,
  LiveRehearsalScreen,
  BeforeAfterScreen,
  PaywallScreen,
} from '../screens';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Onboarding swaps to the main app once completed. The drill flow, locked
// cards, and paywall live above the tabs so they present over the dashboard.
export function RootNavigator() {
  const colors = useColors();
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  // Shared options for the few screens that show a back-arrow header.
  const darkHeader = {
    headerShown: true,
    title: '',
    headerTintColor: colors.text,
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
  } as const;

  // Freemium: after onboarding the user lands straight in the app and explores
  // on the free tier (the analyze-rep backend caps free users per day). The
  // paywall is now only reached by an explicit upgrade tap or a daily-cap hit —
  // it presents as a skippable modal (see the Paywall route below).
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      {!hasCompletedOnboarding ? (
        <Stack.Screen name="Onboarding" component={OnboardingNavigator} />
      ) : (
        <Stack.Group>
          <Stack.Screen name="Main" component={MainTabs} />

          <Stack.Screen
            name="DrillSession"
            component={DrillSessionScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen name="Feedback" component={FeedbackScreen} />
          <Stack.Screen
            name="SessionSummary"
            component={SessionSummaryScreen}
            options={{ gestureEnabled: false }}
          />

          <Stack.Screen
            name="LiveConversationPrep"
            component={LiveConversationPrepScreen}
            options={darkHeader}
          />
          <Stack.Screen
            name="EveningReview"
            component={EveningReviewScreen}
            options={darkHeader}
          />
          <Stack.Screen name="Rehearsal" component={RehearsalScreen} options={darkHeader} />
          <Stack.Screen name="LiveRehearsal" component={LiveRehearsalScreen} options={darkHeader} />

          <Stack.Screen
            name="Recap"
            component={RecapScreen}
            options={{ ...darkHeader, presentation: 'modal' }}
          />
          <Stack.Screen name="BeforeAfter" component={BeforeAfterScreen} options={darkHeader} />
          <Stack.Screen
            name="Paywall"
            component={PaywallScreen}
            options={{ presentation: 'modal' }}
          />
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
}
