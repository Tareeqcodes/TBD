import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { useAppStore, getActiveLanguage } from '../store/useAppStore';
import { promptTexts } from '../constants/prompts';
import { prefetch } from './speech';

const today = () => new Date().toISOString().slice(0, 10);
// Offline fallback morning prompts, in the active practice language.
const staticFallback = () => promptTexts(getActiveLanguage(), 'speed_round');

// Step 6 — warm premium-voice audio for freshly-fetched prompts, so hands-free /
// read-aloud playback is instant. Only when the user actually reads prompts
// aloud; `prefetch` itself no-ops unless premium voice is available (Pro).
function warmPrompts(prompts: string[]): void {
  const s = useAppStore.getState();
  if (!s.handsFreeModeEnabled && !s.ttsEnabled) return;
  void prefetch(prompts, { language: getActiveLanguage() });
}

// Returns today's morning warm-up prompts: cached if already fetched today,
// else asks Claude (via the analyze-rep function) for a fresh set and caches it.
// Always resolves to a usable list — falls back to the static pool on any issue.
export async function ensureDailyPrompts(): Promise<string[]> {
  const store = useAppStore.getState();
  const cached = store.byLang[store.activeLanguage].dailyPrompts;
  if (cached && cached.date === today() && cached.prompts.length >= 3) {
    return cached.prompts;
  }

  if (!isAppwriteConfigured) {
    const fallback = staticFallback();
    store.setDailyPrompts(today(), fallback);
    warmPrompts(fallback);
    return fallback;
  }

  try {
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'suggest_prompts', count: 6, language: getActiveLanguage() }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.prompts) && parsed.prompts.length >= 3) {
      store.setDailyPrompts(today(), parsed.prompts);
      warmPrompts(parsed.prompts);
      return parsed.prompts;
    }
  } catch {
    // fall through to fallback
  }

  const fallback = staticFallback();
  store.setDailyPrompts(today(), fallback);
  warmPrompts(fallback);
  return fallback;
}

/** Today's cached prompts, or null if not fetched yet today. */
export function todaysPrompts(): string[] | null {
  const store = useAppStore.getState();
  const cached = store.byLang[store.activeLanguage].dailyPrompts;
  return cached && cached.date === today() ? cached.prompts : null;
}

const STATIC_CURVEBALLS: Record<string, string[]> = {
  en: [
    "Your friend says: 'I think you're making a big mistake.' — respond.",
    "A stranger asks: 'So what do you actually do all day?' — respond.",
    "Your boss says: 'I'm not sure you're ready for this.' — respond.",
    "Someone interrupts: 'Wait, that's completely wrong.' — respond.",
    "At a party someone says: 'Honestly, I find that boring.' — respond.",
  ],
  es: [
    "Tu amigo dice: 'Creo que estás cometiendo un gran error.' — responde.",
    "Un desconocido pregunta: '¿Y tú a qué te dedicas todo el día?' — responde.",
    "Tu jefe dice: 'No estoy seguro de que estés listo para esto.' — responde.",
    "Alguien te interrumpe: 'Espera, eso está completamente mal.' — responde.",
    "En una fiesta alguien dice: 'Sinceramente, eso me parece aburrido.' — responde.",
  ],
};

// Fresh each time (no caching) — Evening Review reactive practice.
export async function fetchCurveballs(count = 5): Promise<string[]> {
  const fallback = STATIC_CURVEBALLS[getActiveLanguage()] ?? STATIC_CURVEBALLS.en;
  if (!isAppwriteConfigured) return fallback;
  try {
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        action: 'suggest_prompts',
        style: 'curveball',
        count,
        language: getActiveLanguage(),
      }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.prompts) && parsed.prompts.length >= 3) {
      return parsed.prompts;
    }
  } catch {
    // fall through
  }
  return fallback;
}
