import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Daily local reminder so the speaking habit actually sticks. Everything here
// is local (no push server) — one repeating daily notification at the user's
// chosen time.
//
// IMPORTANT: expo-notifications throws at IMPORT time inside Expo Go (SDK 53+
// removed remote-notification support, and the module auto-registers a push
// listener on load). So we must NEVER statically import it — we lazy-`require`
// it only in a real dev/production build. In Expo Go everything here no-ops.

const isExpoGo = Constants.executionEnvironment === 'storeClient';

// Loaded lazily so the module is never evaluated under Expo Go.
type NotificationsModule = typeof import('expo-notifications');
let cached: NotificationsModule | null = null;

function getNotifications(): NotificationsModule | null {
  if (isExpoGo) return null;
  if (!cached) {
    try {
      cached = require('expo-notifications') as NotificationsModule;
    } catch {
      return null;
    }
  }
  return cached;
}

/** True if reminders can actually be scheduled (i.e. not Expo Go). */
export const notificationsSupported = !isExpoGo;

const ANDROID_CHANNEL_ID = 'daily-reminder';

// A small rotation so the reminder doesn't feel robotic. The OS only shows one
// per fire; we pick at schedule time.
const REMINDER_COPY = [
  { title: 'Time for your reps 🎤', body: 'A 2-minute session keeps your streak alive.' },
  { title: "Don't lose your flow", body: 'Drop in for a quick speaking warm-up.' },
  { title: 'Your daily practice is waiting', body: 'Sound more natural — one short session.' },
  { title: 'Keep the streak going 🔥', body: 'Just a couple of reps today.' },
];

function pickCopy() {
  return REMINDER_COPY[Math.floor(Math.random() * REMINDER_COPY.length)];
}

/** Parse "HH:mm" → {hour, minute}. Returns null if malformed. */
export function parseTime(time: string | null): { hour: number; minute: number } | null {
  if (!time) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/** Set the foreground handler once (no-op in Expo Go). */
export function configureNotifications(): void {
  const N = getNotifications();
  if (!N) return;
  N.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

async function ensureAndroidChannel(N: NotificationsModule): Promise<void> {
  if (Platform.OS !== 'android') return;
  await N.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Daily reminder',
    importance: N.AndroidImportance.DEFAULT,
  });
}

/** Ask for notification permission. Returns true if granted (false in Expo Go). */
export async function requestNotificationPermission(): Promise<boolean> {
  const N = getNotifications();
  if (!N) return false;
  const existing = await N.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const req = await N.requestPermissionsAsync();
    status = req.status;
  }
  return status === 'granted';
}

/**
 * Apply the user's reminder preference: cancel any existing daily reminder and,
 * if a time is set, schedule a repeating daily notification. Safe to call on
 * every launch and whenever the setting changes. No-ops in Expo Go.
 */
export async function syncDailyReminder(time: string | null): Promise<void> {
  const N = getNotifications();
  if (!N) return;
  try {
    await N.cancelAllScheduledNotificationsAsync();
    const parsed = parseTime(time);
    if (!parsed) return; // reminder off

    const granted = await requestNotificationPermission();
    if (!granted) return;

    await ensureAndroidChannel(N);
    const copy = pickCopy();
    await N.scheduleNotificationAsync({
      content: {
        title: copy.title,
        body: copy.body,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
      trigger: {
        type: N.SchedulableTriggerInputTypes.DAILY,
        hour: parsed.hour,
        minute: parsed.minute,
      },
    });
  } catch {
    // Notifications are a nice-to-have — never let them crash the app.
  }
}
