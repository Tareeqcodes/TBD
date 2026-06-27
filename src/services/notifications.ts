import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

// Daily local reminder so the speaking habit actually sticks. Everything here
// is local (no push server) — one repeating daily notification at the user's
// chosen time. Expo Go has limited notification support on Android; this is
// fully functional in a dev/production build.

const ANDROID_CHANNEL_ID = 'daily-reminder';

// A small rotation so the reminder doesn't feel robotic. The OS only shows one
// per fire; we pick at schedule time.
const REMINDER_COPY = [
  { title: 'Time for your reps 🎤', body: 'A 2-minute session keeps your streak alive.' },
  { title: "Don't lose your flow", body: 'Drop in for a quick speaking warm-up.' },
  { title: 'Your daily ritual is waiting', body: 'Sound more natural — one short session.' },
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

async function ensureAndroidChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
    name: 'Daily reminder',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Ask for notification permission. Returns true if granted. */
export async function requestNotificationPermission(): Promise<boolean> {
  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const req = await Notifications.requestPermissionsAsync();
    status = req.status;
  }
  return status === 'granted';
}

/**
 * Apply the user's reminder preference: cancel any existing daily reminder and,
 * if a time is set, schedule a repeating daily notification. Safe to call on
 * every launch and whenever the setting changes.
 */
export async function syncDailyReminder(time: string | null): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
    const parsed = parseTime(time);
    if (!parsed) return; // reminder off

    const granted = await requestNotificationPermission();
    if (!granted) return;

    await ensureAndroidChannel();
    const copy = pickCopy();
    await Notifications.scheduleNotificationAsync({
      content: {
        title: copy.title,
        body: copy.body,
        ...(Platform.OS === 'android' ? { channelId: ANDROID_CHANNEL_ID } : {}),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: parsed.hour,
        minute: parsed.minute,
      },
    });
  } catch {
    // Notifications are a nice-to-have — never let them crash the app.
  }
}
