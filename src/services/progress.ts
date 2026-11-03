import { supabase } from '../lib/supabase';
import { isSupabaseConfigured } from '../config/env';
import {
  useAppStore,
  type Language,
  type StreakState,
  type GamificationSnapshot,
  type LangProgressSnapshot,
} from '../store/useAppStore';
import { defaultAccent } from '../constants/languages';

// Cloud backup of progress on Supabase, keyed by user_id. One row per user, the
// whole snapshot stored in a single JSONB column (`data`) for O(1) upsert. Local
// persistence stays the offline-first cache; the cloud row is the durable source
// of truth. Streak + XP + badges are SHARED across languages; per-language skill
// stats live under `byLang`.

export interface ProgressSnapshot {
  streak: StreakState;
  activeDays: string[];
  gamification: GamificationSnapshot;
  byLang: Record<Language, LangProgressSnapshot>;
}

const EMPTY_GAMIFICATION: GamificationSnapshot = {
  xp: 0,
  badges: [],
  quickReps: 0,
  cleanFillerStreak: 0,
  totalReps: 0,
};

const emptyLangSnapshot = (language: Language = 'en'): LangProgressSnapshot => ({
  scoreHistory: [],
  reflexHistory: [],
  bestReflexMs: null,
  bestFluencyScore: null,
  bestCombo: 0,
  spokenMs: 0,
  accent: defaultAccent(language),
  level: null,
});

// Fill any missing fields so a partial/older stored snapshot is always complete.
function normalize(raw: any): ProgressSnapshot {
  const byLang = raw?.byLang ?? {};
  const gam = raw?.gamification ?? {};
  return {
    streak: {
      current: raw?.streak?.current ?? 0,
      longest: raw?.streak?.longest ?? 0,
      lastActiveDate: raw?.streak?.lastActiveDate ?? null,
    },
    activeDays: Array.isArray(raw?.activeDays) ? raw.activeDays : [],
    gamification: {
      xp: gam.xp ?? 0,
      badges: Array.isArray(gam.badges) ? gam.badges : [],
      quickReps: gam.quickReps ?? 0,
      cleanFillerStreak: gam.cleanFillerStreak ?? 0,
      totalReps: gam.totalReps ?? 0,
    },
    byLang: {
      en: { ...emptyLangSnapshot('en'), ...(byLang.en ?? {}) },
      es: { ...emptyLangSnapshot('es'), ...(byLang.es ?? {}) },
    },
  };
}

export async function loadProgress(userId: string): Promise<ProgressSnapshot | null> {
  if (!isSupabaseConfigured) return null;
  try {
    const { data, error } = await supabase
      .from('progress')
      .select('data')
      .eq('user_id', userId)
      .maybeSingle();
    if (error || !data?.data) return null; // no row yet / offline
    return normalize(data.data);
  } catch {
    return null;
  }
}

export async function saveProgress(userId: string, p: ProgressSnapshot): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await supabase
      .from('progress')
      .upsert({ user_id: userId, data: p as any, updated_at: new Date().toISOString() });
  } catch {
    // give up silently — local persistence still holds the data
  }
}

const minNullable = (a: number | null, b: number | null) =>
  a == null ? b : b == null ? a : Math.min(a, b);
const maxNullable = (a: number | null, b: number | null) =>
  a == null ? b : b == null ? a : Math.max(a, b);

function mergeGamification(a: GamificationSnapshot, b: GamificationSnapshot): GamificationSnapshot {
  return {
    xp: Math.max(a.xp, b.xp),
    badges: Array.from(new Set([...a.badges, ...b.badges])),
    quickReps: Math.max(a.quickReps, b.quickReps),
    cleanFillerStreak: Math.max(a.cleanFillerStreak, b.cleanFillerStreak),
    totalReps: Math.max(a.totalReps, b.totalReps),
  };
}

function mergeLang(a: LangProgressSnapshot, b: LangProgressSnapshot): LangProgressSnapshot {
  // Prefer the "longer" side as the primary for preferences (accent/level), so a
  // device with real history wins over an empty one.
  const primary = a.scoreHistory.length >= b.scoreHistory.length ? a : b;
  return {
    scoreHistory: a.scoreHistory.length >= b.scoreHistory.length ? a.scoreHistory : b.scoreHistory,
    reflexHistory:
      a.reflexHistory.length >= b.reflexHistory.length ? a.reflexHistory : b.reflexHistory,
    bestReflexMs: minNullable(a.bestReflexMs, b.bestReflexMs),
    bestFluencyScore: maxNullable(a.bestFluencyScore, b.bestFluencyScore),
    bestCombo: Math.max(a.bestCombo, b.bestCombo),
    spokenMs: Math.max(a.spokenMs ?? 0, b.spokenMs ?? 0),
    accent: primary.accent ?? a.accent ?? b.accent,
    level: primary.level ?? a.level ?? b.level ?? null,
  };
}

/**
 * Delete the user's cloud data: the progress row + any server-captured phrasing
 * rows. Best-effort — never throws (used by the "Delete my data" flow, which also
 * wipes local state + recordings).
 */
export async function deleteCloudData(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await supabase.from('progress').delete().eq('user_id', userId);
  } catch {
    // no row / offline — ignore
  }
  try {
    await supabase.from('phrasings').delete().eq('user_id', userId);
  } catch {
    // no rows / offline — ignore
  }
}

/** Merge so neither offline-local nor cloud progress is ever lost. */
export function mergeProgress(local: ProgressSnapshot, cloud: ProgressSnapshot): ProgressSnapshot {
  const localDate = local.streak.lastActiveDate ?? '';
  const cloudDate = cloud.streak.lastActiveDate ?? '';
  const base = cloudDate > localDate ? cloud.streak : local.streak;
  const languages: Language[] = ['en', 'es'];
  const byLang = {} as Record<Language, LangProgressSnapshot>;
  for (const lng of languages) {
    byLang[lng] = mergeLang(
      local.byLang[lng] ?? emptyLangSnapshot(),
      cloud.byLang[lng] ?? emptyLangSnapshot()
    );
  }
  return {
    streak: {
      current: base.current,
      lastActiveDate: base.lastActiveDate,
      longest: Math.max(local.streak.longest, cloud.streak.longest),
    },
    activeDays: Array.from(new Set([...local.activeDays, ...cloud.activeDays])).sort(),
    gamification: mergeGamification(local.gamification, cloud.gamification),
    byLang,
  };
}

/** Snapshot the live store into the cloud shape (drops local-only fields). */
export function localSnapshot(): ProgressSnapshot {
  const s = useAppStore.getState();
  const byLang = {} as Record<Language, LangProgressSnapshot>;
  (Object.keys(s.byLang) as Language[]).forEach((lng) => {
    const lp = s.byLang[lng];
    byLang[lng] = {
      scoreHistory: lp.scoreHistory,
      reflexHistory: lp.reflexHistory,
      bestReflexMs: lp.bestReflexMs,
      bestFluencyScore: lp.bestFluencyScore,
      bestCombo: lp.bestCombo,
      spokenMs: lp.spokenMs,
      accent: lp.accent,
      level: lp.level,
    };
  });
  return {
    streak: s.streak,
    activeDays: s.activeDays,
    gamification: {
      xp: s.xp,
      badges: s.badges,
      quickReps: s.quickReps,
      cleanFillerStreak: s.cleanFillerStreak,
      totalReps: s.totalReps,
    },
    byLang,
  };
}

let syncing = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Push progress changes to the cloud (debounced). Call once after bootstrap. */
export function startProgressSync(userId: string): void {
  if (syncing || !isSupabaseConfigured) return;
  syncing = true;
  useAppStore.subscribe((state, prev) => {
    const changed =
      state.streak !== prev.streak ||
      state.activeDays !== prev.activeDays ||
      state.xp !== prev.xp ||
      state.badges !== prev.badges ||
      state.byLang !== prev.byLang;
    if (!changed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      saveProgress(userId, localSnapshot());
    }, 1500);
  });
}
