import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Notifications from 'expo-notifications';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAppStore } from './src/store/useAppStore';
import { ensureSession } from './src/services/session';
import { loadProgress, saveProgress, mergeProgress, startProgressSync } from './src/services/progress';
import { syncDailyReminder } from './src/services/notifications';
import { logEvent } from './src/services/analytics';
import { colors } from './src/theme';

// Show reminders even if the app is foregrounded.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.background,
    card: colors.background,
    text: colors.text,
    border: colors.border,
    primary: colors.accent,
  },
};

export default function App() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // Wait for persisted state (streaks, progress, settings) to load before the
  // first render, so returning users don't flash the onboarding screen.
  const [hydrated, setHydrated] = useState(useAppStore.persist.hasHydrated());
  useEffect(() => {
    const unsub = useAppStore.persist.onFinishHydration(() => setHydrated(true));
    if (useAppStore.persist.hasHydrated()) setHydrated(true);
    return unsub;
  }, []);

  // Re-apply the daily reminder schedule once settings are loaded (covers a
  // reboot/reinstall where the OS cleared scheduled notifications).
  useEffect(() => {
    if (!hydrated) return;
    syncDailyReminder(useAppStore.getState().dailyReminderTime);
  }, [hydrated]);

  // Once local state is loaded: get a silent anonymous identity, then reconcile
  // local progress with the cloud (so nothing is lost), and keep them in sync.
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    (async () => {
      const userId = await ensureSession();
      if (cancelled || !userId) return;
      const store = useAppStore.getState();
      store.setUserId(userId);
      logEvent('app_open');

      const local = {
        streak: store.streak,
        bestReflexMs: store.bestReflexMs,
        scoreHistory: store.scoreHistory,
        activeDays: store.activeDays,
        gamification: {
          xp: store.xp,
          badges: store.badges,
          bestFluencyScore: store.bestFluencyScore,
          bestCombo: store.bestCombo,
          quickReps: store.quickReps,
          cleanFillerStreak: store.cleanFillerStreak,
          reflexHistory: store.reflexHistory,
          totalReps: store.totalReps,
        },
      };
      const cloud = await loadProgress(userId);
      if (cancelled) return;
      if (cloud) {
        const merged = mergeProgress(local, cloud);
        useAppStore.getState().hydrateProgress(merged);
        saveProgress(userId, merged);
      } else {
        saveProgress(userId, local);
      }
      startProgressSync(userId);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated]);

  return (
    <SafeAreaProvider>
      <NavigationContainer theme={navTheme}>
        <StatusBar style="dark" />
        {hydrated && fontsLoaded ? (
          <RootNavigator />
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.background }} />
        )}
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
