import React, { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { DarkTheme, DefaultTheme, NavigationContainer, Theme } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  useFonts,
  Gabarito_400Regular,
  Gabarito_500Medium,
  Gabarito_600SemiBold,
  Gabarito_700Bold,
  Gabarito_800ExtraBold,
  Gabarito_900Black,
} from '@expo-google-fonts/gabarito';
import { JetBrainsMono_500Medium, JetBrainsMono_700Bold } from '@expo-google-fonts/jetbrains-mono';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAppStore } from './src/store/useAppStore';
import { ensureSession } from './src/services/session';
import { loadProgress, saveProgress, mergeProgress, startProgressSync, localSnapshot } from './src/services/progress';
import { syncDailyReminder, configureNotifications } from './src/services/notifications';
import { initPurchases } from './src/services/purchases';
import { logEvent } from './src/services/analytics';
import { flushPendingReps } from './src/services/repRetry';
import { ThemeProvider, useTheme } from './src/theme';
import { ToastProvider, ErrorBoundary } from './src/components';

// Show reminders even if the app is foregrounded (no-op under Expo Go).
configureNotifications();

// The navigation container's theme + status-bar style track the active scheme.
function ThemedRoot({ ready }: { ready: boolean }) {
  const { colors, scheme } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme: Theme = {
    ...base,
    colors: {
      ...base.colors,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      primary: colors.accent,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {ready ? (
        <RootNavigator />
      ) : (
        <View style={{ flex: 1, backgroundColor: colors.background }} />
      )}
    </NavigationContainer>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Gabarito_400Regular,
    Gabarito_500Medium,
    Gabarito_600SemiBold,
    Gabarito_700Bold,
    Gabarito_800ExtraBold,
    Gabarito_900Black,
    JetBrainsMono_500Medium,
    JetBrainsMono_700Bold,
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

  // Re-score any reps whose AI analysis failed earlier (offline / flaky network):
  // once on open, and each time the app returns to the foreground. Best-effort.
  useEffect(() => {
    if (!hydrated) return;
    void flushPendingReps();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void flushPendingReps();
    });
    return () => sub.remove();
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
      // Configure RevenueCat with the now-known userId + sync Pro entitlement
      // (no-op in Expo Go / until an API key is set).
      initPurchases();

      const local = localSnapshot();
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
      <ThemeProvider>
        <ErrorBoundary>
          <ToastProvider>
            <ThemedRoot ready={hydrated && fontsLoaded} />
          </ToastProvider>
        </ErrorBoundary>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
