import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { useAppStore, getActiveLanguage, type DrillMode } from '../store/useAppStore';
import { promptTexts } from '../constants/prompts';
import { assessSkill, type CueDifficulty } from '../lib/difficulty';
import { prefetch } from './speech';

const today = () => new Date().toISOString().slice(0, 10);
// Offline fallback morning prompts, in the active practice language.
const staticFallback = () => promptTexts(getActiveLanguage(), 'speed_round');

// Phase 2 — the personalization signal sent with cue requests, so generated cues
// steer toward the phrasings/structures this user keeps getting wrong (the
// "forcing function"). Undefined for a user with no tracked mistakes yet, so
// their cues stay fully generic.
export interface CueFocus {
  phrases: { natural: string; issueType: string }[];
  errorTypes: string[];
}

// Phase 5 — how demanding the generated cues should be, from the user's tier.
export function cueDifficulty(): CueDifficulty {
  const s = useAppStore.getState();
  return assessSkill(s.byLang[s.activeLanguage]).cue;
}

export function buildCueFocus(): CueFocus | undefined {
  const items = useAppStore
    .getState()
    .phrasings.filter((p) => p.natural && p.status !== 'owned')
    .sort(
      (a, b) =>
        b.count - b.fixedCount - (a.count - a.fixedCount) ||
        (a.lastSeen < b.lastSeen ? 1 : -1)
    )
    .slice(0, 6);
  if (items.length === 0) return undefined;
  return {
    phrases: items.map((p) => ({ natural: p.natural, issueType: p.issueType })),
    errorTypes: Array.from(new Set(items.map((p) => p.issueType))).slice(0, 4),
  };
}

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
      JSON.stringify({ action: 'suggest_prompts', count: 6, language: getActiveLanguage(), focus: buildCueFocus(), difficulty: cueDifficulty() }),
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

// Pre-generate the premium-voice audio for a session's cues so the drill's
// read-aloud is instant AND reliably premium — fresh AI cues are otherwise a
// cache miss every time, so speak() would fetch live during the countdown and
// often fall back to the robotic device voice. Called when a drill actually
// starts (for the chosen mode only). No-op unless the user reads cues aloud and
// premium voice is available.
export function warmCueAudio(cues: string[]): void {
  const s = useAppStore.getState();
  if (!s.ttsEnabled && !s.handsFreeModeEnabled) return;
  void prefetch(cues, { language: getActiveLanguage() });
}

// Fresh AI-generated cues for a drill session, mode-aware (speed_round vs
// sentence_completion). Text only — call warmCueAudio() separately when the
// drill starts. Falls back to the shuffled seed pool when offline, on error, or
// if generation is slow, so a drill ALWAYS starts promptly.
export async function fetchSessionPrompts(mode: DrillMode, count: number): Promise<string[]> {
  const pool = shuffle(promptTexts(getActiveLanguage(), mode)).slice(0, count);
  if (!isAppwriteConfigured) return pool;
  try {
    const exec = functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ action: 'suggest_prompts', style: mode, count, language: getActiveLanguage(), focus: buildCueFocus(), difficulty: cueDifficulty() }),
      false
    );
    // Cap the wait so a cold function never leaves the user staring at a spinner.
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000));
    const execution = await Promise.race([exec, timeout]);
    if (!execution) return pool;
    const parsed = JSON.parse(execution.responseBody || '{}');
    if (parsed.status === 'ok' && Array.isArray(parsed.prompts) && parsed.prompts.length >= 3) {
      const ai = parsed.prompts.filter((p: unknown) => typeof p === 'string' && (p as string).trim());
      if (ai.length >= 3) return ai.slice(0, count);
    }
  } catch {
    // fall through to pool
  }
  return pool;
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

// Randomize order so repeated sessions don't feel identical (esp. the static
// fallback pool). The fresh-from-Claude path already varies its content.
function shuffle<T>(list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Fresh each time (no caching) — Evening Review reactive practice.
export async function fetchCurveballs(count = 5): Promise<string[]> {
  const fallback = STATIC_CURVEBALLS[getActiveLanguage()] ?? STATIC_CURVEBALLS.en;
  if (!isAppwriteConfigured) return shuffle(fallback);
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
      return shuffle(parsed.prompts);
    }
  } catch {
    // fall through
  }
  return shuffle(fallback);
}
