import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { useAppStore } from '../store/useAppStore';
import { PROMPTS } from '../constants/prompts';

const today = () => new Date().toISOString().slice(0, 10);
const STATIC_FALLBACK = PROMPTS.speed_round.map((p) => p.text);

// Returns today's morning warm-up prompts: cached if already fetched today,
// else asks Claude (via the analyze-rep function) for a fresh set and caches it.
// Always resolves to a usable list — falls back to the static pool on any issue.
export async function ensureDailyPrompts(): Promise<string[]> {
  const store = useAppStore.getState();
  const cached = store.dailyPrompts;
  if (cached && cached.date === today() && cached.prompts.length >= 3) {
    return cached.prompts;
  }

  if (!isAppwriteConfigured) {
    store.setDailyPrompts(today(), STATIC_FALLBACK);
    return STATIC_FALLBACK;
  }

  try {
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'suggest_prompts', count: 6 }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.prompts) && parsed.prompts.length >= 3) {
      store.setDailyPrompts(today(), parsed.prompts);
      return parsed.prompts;
    }
  } catch {
    // fall through to fallback
  }

  store.setDailyPrompts(today(), STATIC_FALLBACK);
  return STATIC_FALLBACK;
}

/** Today's cached prompts, or null if not fetched yet today. */
export function todaysPrompts(): string[] | null {
  const cached = useAppStore.getState().dailyPrompts;
  return cached && cached.date === today() ? cached.prompts : null;
}

const STATIC_CURVEBALLS = [
  "Your friend says: 'I think you're making a big mistake.' — respond.",
  "A stranger asks: 'So what do you actually do all day?' — respond.",
  "Your boss says: 'I'm not sure you're ready for this.' — respond.",
  "Someone interrupts: 'Wait, that's completely wrong.' — respond.",
  "At a party someone says: 'Honestly, I find that boring.' — respond.",
];

// Fresh each time (no caching) — Evening Review reactive practice.
export async function fetchCurveballs(count = 5): Promise<string[]> {
  if (!isAppwriteConfigured) return STATIC_CURVEBALLS;
  try {
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'suggest_prompts', style: 'curveball', count }),
      false
    );
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.prompts) && parsed.prompts.length >= 3) {
      return parsed.prompts;
    }
  } catch {
    // fall through
  }
  return STATIC_CURVEBALLS;
}
