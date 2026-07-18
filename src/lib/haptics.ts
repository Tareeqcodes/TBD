import * as Haptics from 'expo-haptics';

// Thin, crash-proof wrapper. Haptics are a nicety — every call swallows errors
// so an unsupported device / simulator / Expo Go web never breaks a flow.

export const haptics = {
  /** Light tap — subtle confirmations (e.g. recording stopped). */
  light: () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  /** Medium tap — a moment of consequence (e.g. the mic goes live). */
  medium: () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  },
  /** Success buzz — celebrations (new best, badge, streak record). */
  success: () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
};
