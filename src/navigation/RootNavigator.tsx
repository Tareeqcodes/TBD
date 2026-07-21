import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColors } from '../theme';
import { useAppStore } from '../store/useAppStore';
import { entitled } from '../config/features';
import { OnboardingNavigator } from './OnboardingNavigator';
import { MainTabs } from './MainTabs';
import {
  ModePickerScreen,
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
  const isSubscribed = useAppStore((s) => s.isSubscribed);

  // Shared options for the few screens that show a back-arrow header.
  const darkHeader = {
    headerShown: true,
    title: '',
    headerTintColor: colors.text,
    headerStyle: { backgroundColor: colors.background },
    headerShadowVisible: false,
  } as const;

  // Hard paywall: after the free onboarding demo, Pro is required to enter the
  // app. Inert while UNLOCK_ALL=true (entitled() is always true), so dev/Expo Go
  // is unaffected; flip UNLOCK_ALL=false in the production build to enforce it.
  const needsPaywall = hasCompletedOnboarding && !entitled(isSubscribed);

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      {!hasCompletedOnboarding ? (
        <Stack.Screen name="Onboarding" component={OnboardingNavigator} />
      ) : needsPaywall ? (
        <Stack.Screen
          name="Paywall"
          component={PaywallScreen}
          initialParams={{ required: true }}
          options={{ gestureEnabled: false }}
        />
      ) : (
        <Stack.Group>
          <Stack.Screen name="Main" component={MainTabs} />

          <Stack.Screen
            name="ModePicker"
            component={ModePickerScreen}
            options={darkHeader}
          />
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
