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
import { getCurrentUser } from './src/services/session';
import { initAfterAuth } from './src/services/appBootstrap';
import { syncDailyReminder, configureNotifications } from './src/services/notifications';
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

  // Once local state is loaded: check for an existing signed-in account. If one
  // exists, restore it and reconcile local ↔ cloud progress. If not, the store's
  // userId stays null and the navigator shows the Login screen (the login flow
  // runs initAfterAuth itself on success). Anonymous sessions no longer exist.
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    (async () => {
      try {
        const user = await getCurrentUser();
        if (cancelled) return;
        if (!user) {
          // Definitively no session (401) — clear any stale persisted identity
          // so the gate routes to Login.
          useAppStore.getState().clearAuthUser();
          return;
        }
        useAppStore.getState().setAuthUser(user);
        await initAfterAuth(user.id);
      } catch {
        // Couldn't validate (offline / timeout / server error). Don't sign the
        // user out — keep the persisted identity so a returning user stays in
        // and the app degrades gracefully; we re-validate on the next launch.
        if (cancelled) return;
        const uid = useAppStore.getState().userId;
        if (uid) {
          try {
            await initAfterAuth(uid);
          } catch {
            // best-effort — cloud reconcile/sync will retry next launch
          }
        }
      }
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
