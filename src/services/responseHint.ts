import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { entitled } from '../config/features';
import { getActiveLanguage, useAppStore, type Language } from '../store/useAppStore';

// A recovery line tailored to the EXACT prompt on screen — powers "Need a
// line?" (Curveball) and the Stuck Helper (Speed Round, Live Rehearsal).
// Callers prefetch this ahead of time (on early silence, or as soon as the
// prompt is known) and cache it, so it's usually already ready by the moment
// it would be shown — never fetched live at the freeze moment itself.
export interface ResponseHint {
  /** A natural way to begin answering this specific prompt right now. */
  starter: string;
  /** A short stalling/bridging line, specific to this prompt. */
  buySecond: string;
  /** A short assertive/pushback line, specific to this prompt. */
  holdGround: string;
}

// Deliberately worded differently from the phrases these replaced, so it's
// obvious at a glance whether a real tailored hint came back or the app fell
// back (e.g. the function isn't deployed yet, or the device is offline).
const FALLBACKS: Record<Language, ResponseHint> = {
  en: {
    starter: 'Start with the first honest thing that comes to mind.',
    buySecond: 'Good question — let me put that properly.',
    holdGround: "I'd want to push back on that a little.",
  },
  es: {
    starter: 'Empieza con lo primero honesto que se te ocurra.',
    buySecond: 'Buena pregunta — déjame decirlo bien.',
    holdGround: 'En eso no estoy del todo de acuerdo.',
  },
};

/** The generic fallback for the active language — used until a real fetch resolves. */
export function fallbackResponseHint(): ResponseHint {
  return FALLBACKS[getActiveLanguage()];
}

/**
 * Fetch a hint tailored to `promptText` (a speed-round cue, a curveball, or
 * what a rehearsal partner just said). `scenario` is optional broader context
 * (e.g. the rehearsal's overall situation) — omit it when promptText already
 * IS the whole situation (curveballs, speed-round cues).
 */
export async function fetchResponseHint(promptText: string, scenario?: string): Promise<ResponseHint> {
  const fallback = fallbackResponseHint();
  if (!isAppwriteConfigured || !promptText.trim()) return fallback;
  try {
    const { userId, isSubscribed } = useAppStore.getState();
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        action: 'suggest_response_hint',
        promptText,
        scenario,
        language: getActiveLanguage(),
        userId,
        subscribed: entitled(isSubscribed),
      }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok') {
      return {
        starter: parsed.starter || fallback.starter,
        buySecond: parsed.buy_second || fallback.buySecond,
        holdGround: parsed.hold_ground || fallback.holdGround,
      };
    }
  } catch {
    // fall through
  }
  return fallback;
}
