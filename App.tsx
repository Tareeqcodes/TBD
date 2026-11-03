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
import * as Sentry from '@sentry/react-native';
import { sentryDsn } from './src/config/env';
import { RootNavigator } from './src/navigation/RootNavigator';
import { useAppStore } from './src/store/useAppStore';
import { supabase } from './src/lib/supabase';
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

// Crash + error monitoring. Only initializes when a real DSN is set in app.json
// (extra.sentryDsn) — otherwise it's a no-op, so local/placeholder runs are clean.
if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    // Capture 100% of errors; sample a slice of performance traces.
    tracesSampleRate: 0.2,
    // Set to true temporarily if you need to debug Sentry itself.
    debug: false,
  });
}

function App() {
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

  // Once local state is loaded: restore the Supabase session. getCurrentUser()
  // reads it from local storage (no network), so a returning user is never
  // signed out for being offline — Supabase refreshes the token in the
  // background. If there's no session, userId stays null and the navigator shows
  // Login (the login flow runs initAfterAuth itself on success).
  useEffect(() => {
    if (!hydrated) return;
    let cancelled = false;
    (async () => {
      const user = await getCurrentUser();
      if (cancelled) return;
      if (!user) {
        useAppStore.getState().clearAuthUser();
        return;
      }
      useAppStore.getState().setAuthUser(user);
      await initAfterAuth(user.id);
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated]);

  // Keep the app in sync with Supabase's auth state. The important case: when a
  // refresh token expires or the session is revoked, Supabase emits SIGNED_OUT —
  // we clear the identity so the gate routes to Login instead of leaving the user
  // on a broken screen where every backend call 401s. (Our own sign-out already
  // clears auth; calling it again here is idempotent.)
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') useAppStore.getState().clearAuthUser();
    });
    return () => data.subscription.unsubscribe();
  }, []);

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

// Sentry.wrap enables native crash handling, touch/navigation breadcrumbs, and
// (with the config plugin) source-mapped stack traces.
export default Sentry.wrap(App);
