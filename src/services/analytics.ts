import { ID } from 'react-native-appwrite';
import { Platform } from 'react-native';
import { databases } from '../lib/appwrite';
import { appwriteConfig, isAnalyticsConfigured } from '../config/env';
import { useAppStore } from '../store/useAppStore';

// Lightweight product analytics (spec Section 16). One Appwrite document per
// event so we can see the funnel: onboarding → first session → repeat. This is
// strictly fire-and-forget — it must never block UI or throw into a screen.
//
// To enable: create a `dbevents` collection (see docs/ANALYTICS_SETUP.md) and
// set appwriteEventsCollectionId in app.json. Until then logEvent() no-ops.

export type AnalyticsEvent =
  | 'app_open'
  | 'sign_in'
  | 'onboarding_completed'
  | 'session_started'
  | 'rep_completed'
  | 'session_completed'
  | 'home_card_tapped'
  | 'practice_library_tapped'
  | 'paywall_hit'
  | 'rehearsal_started'
  | 'rehearsal_completed'
  | 'echo_completed';

type Props = Record<string, string | number | boolean | null | undefined>;

const { progressDatabaseId: DB, eventsCollectionId: COL } = appwriteConfig;

export function logEvent(name: AnalyticsEvent, props?: Props): void {
  if (!isAnalyticsConfigured) return;
  // Fire-and-forget — don't await, don't surface failures.
  void (async () => {
    try {
      const { userId, activeLanguage } = useAppStore.getState();
      // Every event carries the active practice language so the funnel is
      // sliceable per course (en vs es).
      const merged = { language: activeLanguage, ...props };
      await databases.createDocument(DB, COL, ID.unique(), {
        name,
        userId: userId ?? 'anon',
        platform: Platform.OS,
        props: JSON.stringify(merged),
        ts: new Date().toISOString(),
      });
    } catch {
      // swallow — analytics is best-effort
    }
  })();
}
