import { Platform } from 'react-native';
import { supabase } from '../lib/supabase';
import { isSupabaseConfigured } from '../config/env';
import { useAppStore } from '../store/useAppStore';

// Lightweight product analytics — one Supabase `events` row per event so we can
// see the funnel: onboarding → first session → repeat. Strictly fire-and-forget:
// it must never block UI or throw into a screen.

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

export function logEvent(name: AnalyticsEvent, props?: Props): void {
  if (!isSupabaseConfigured) return;
  // Fire-and-forget — don't await, don't surface failures.
  void (async () => {
    try {
      const { userId, activeLanguage } = useAppStore.getState();
      // RLS keys events to the signed-in user, so skip anonymous events (e.g. an
      // app_open fired before sign-in) — they'd just be rejected.
      if (!userId) return;
      // Every event carries the active practice language so the funnel is
      // sliceable per course (en vs es).
      const merged = { language: activeLanguage, ...props };
      await supabase.from('events').insert({
        user_id: userId,
        name,
        platform: Platform.OS,
        props: merged,
      });
    } catch {
      // swallow — analytics is best-effort
    }
  })();
}
