import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useColors } from '../theme';
import { useAppStore } from '../store/useAppStore';
import { OnboardingNavigator } from './OnboardingNavigator';
import { MainTabs } from './MainTabs';
import {
  LoginScreen,
  DrillSessionScreen,
  FeedbackScreen,
  EchoResultScreen,
  PhraseDrillScreen,
  SessionSummaryScreen,
  EveningReviewScreen,
  RecapScreen,
  LiveRehearsalScreen,
  BeforeAfterScreen,
  PaywallScreen,
  LanguageDetailScreen,
  AddLanguageScreen,
  SwitchingHandoffScreen,
} from '../screens';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

// Onboarding swaps to the main app once completed. The drill flow, locked
// cards, and paywall live above the tabs so they present over the dashboard.
export function RootNavigator() {
  const colors = useColors();
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  // Signed in ⇔ a userId is set (validated against a live Appwrite session at
  // bootstrap; cleared when no session exists). Login is required after onboarding.
  const isSignedIn = useAppStore((s) => s.userId != null);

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
      ) : !isSignedIn ? (
        <Stack.Screen name="Login" component={LoginScreen} />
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
            name="EchoResult"
            component={EchoResultScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen
            name="PhraseDrill"
            component={PhraseDrillScreen}
            options={{ gestureEnabled: false }}
          />
          <Stack.Screen
            name="SessionSummary"
            component={SessionSummaryScreen}
            options={{ gestureEnabled: false }}
          />

          {/* No darkHeader — the redesigned Curveball flow (9a/9b/9c) owns its
              own back affordances (a "Main" link on Start, a chevron on
              Rehearsal), so a system header would just duplicate it. */}
          <Stack.Screen name="EveningReview" component={EveningReviewScreen} />

          {/* No darkHeader — the redesigned brief→live→done flow (10a-10d) owns
              its own back/close affordances, and the live stage is a fixed-dark
              focus surface a system header would sit awkwardly on top of.
              gestureEnabled:false so a swipe-back can't skip the mic/TTS
              cleanup that the in-screen exit paths do. */}
          <Stack.Screen
            name="LiveRehearsal"
            component={LiveRehearsalScreen}
            options={{ gestureEnabled: false }}
          />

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

          {/* Languages: detail (13c) owns its own back; add-paywall (13d) is a
              modal; switching handoff (13e) is a no-gesture full-screen. */}
          <Stack.Screen name="LanguageDetail" component={LanguageDetailScreen} />
          <Stack.Screen
            name="AddLanguage"
            component={AddLanguageScreen}
            options={{ presentation: 'modal' }}
          />
          <Stack.Screen
            name="SwitchingHandoff"
            component={SwitchingHandoffScreen}
            options={{ gestureEnabled: false }}
          />
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
}
