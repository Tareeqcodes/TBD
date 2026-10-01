import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import { useAppStore, getActiveLanguage, type DrillMode, type Focus } from '../store/useAppStore';
import { promptTexts, type PromptCategory } from '../constants/prompts';
import { type Level } from '../constants/languages';
import { assessSkill, type CueDifficulty } from '../lib/difficulty';
import { prefetch } from './speech';

// Phase 2 + #7 — the personalization signal sent with cue requests. `phrases`
// steers cues toward the phrasings the user keeps getting wrong (the "forcing
// function"); `themes` leans the situations toward the life areas they chose in
// onboarding. Undefined when there's nothing to personalize (cues stay generic).
export interface CueFocus {
  phrases: { natural: string; issueType: string }[];
  errorTypes: string[];
  themes: string[];
}

// #7 — the onboarding Focus areas, phrased as situation themes for the cue model.
const FOCUS_THEMES: Record<Focus, string> = {
  work: 'work, interviews, and professional settings',
  social: 'social settings — small talk, dinners, meeting new people',
  hard: "difficult or high-stakes conversations they'd normally avoid",
};

// A user-set CEFR level maps directly to cue demand.
const LEVEL_CUE: Record<Level, CueDifficulty> = {
  A1: 'easy',
  A2: 'easy',
  B1: 'steady',
  B2: 'steady',
  C1: 'stretch',
  C2: 'stretch',
};

// Phase 5 — how demanding the generated cues should be. A self-selected level
// wins (explicit intent); otherwise fall back to the auto skill tier.
export function cueDifficulty(): CueDifficulty {
  const s = useAppStore.getState();
  const lp = s.byLang[s.activeLanguage];
  if (lp?.level) return LEVEL_CUE[lp.level];
  return assessSkill(lp).cue;
}

export function buildCueFocus(): CueFocus | undefined {
  const s = useAppStore.getState();
  const items = s.phrasings
    .filter((p) => p.natural && p.status !== 'owned')
    .sort(
      (a, b) =>
        b.count - b.fixedCount - (a.count - a.fixedCount) ||
        (a.lastSeen < b.lastSeen ? 1 : -1)
    )
    .slice(0, 6);
  const themes = s.focus.map((f) => FOCUS_THEMES[f]).filter(Boolean);
  if (items.length === 0 && themes.length === 0) return undefined;
  return {
    phrases: items.map((p) => ({ natural: p.natural, issueType: p.issueType })),
    errorTypes: Array.from(new Set(items.map((p) => p.issueType))).slice(0, 4),
    themes,
  };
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
export async function fetchSessionPrompts(
  mode: DrillMode,
  count: number,
  category?: PromptCategory
): Promise<string[]> {
  const pool = shuffle(promptTexts(getActiveLanguage(), mode)).slice(0, count);
  if (!isAppwriteConfigured) return pool;
  try {
    const exec = functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        action: 'suggest_prompts',
        style: mode,
        count,
        language: getActiveLanguage(),
        focus: buildCueFocus(),
        difficulty: cueDifficulty(),
        category, // #8 — bias toward a weak topic category when provided
      }),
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
