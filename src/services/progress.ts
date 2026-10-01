import { Permission, Query, Role } from 'react-native-appwrite';
import { databases } from '../lib/appwrite';
import { appwriteConfig, isProgressSyncConfigured } from '../config/env';
import {
  useAppStore,
  type Language,
  type StreakState,
  type GamificationSnapshot,
  type LangProgressSnapshot,
} from '../store/useAppStore';
import { defaultAccent } from '../constants/languages';

// Cloud backup of progress, keyed by the (anonymous) userId. One document per
// user, document id = userId for O(1) upsert. Local persistence stays the
// offline-first cache; the cloud doc is the durable source of truth.
//
// Per-language skill stats live under `byLang` (a JSON column). Streak + XP +
// badges are SHARED across languages (the hybrid model).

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

const emptyByLang = (): Record<Language, LangProgressSnapshot> => ({
  en: emptyLangSnapshot('en'),
  es: emptyLangSnapshot('es'),
});

const { progressDatabaseId: DB, progressCollectionId: COL } = appwriteConfig;

const parse = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== 'string') return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
};

export async function loadProgress(userId: string): Promise<ProgressSnapshot | null> {
  if (!isProgressSyncConfigured) return null;
  try {
    const doc: any = await databases.getDocument(DB, COL, userId);
    const gam = parse<any>(doc.gamification, {});
    // byLang is the new home for per-language stats. Fall back to the legacy
    // flat columns (bestReflexMs/scoreHistory + gamification numbers) → en.
    let byLang = doc.byLang ? parse<Record<Language, LangProgressSnapshot>>(doc.byLang, emptyByLang()) : null;
    if (!byLang) {
      byLang = {
        en: {
          scoreHistory: parse<number[]>(doc.scoreHistory, []),
          reflexHistory: Array.isArray(gam.reflexHistory) ? gam.reflexHistory : [],
          bestReflexMs: doc.bestReflexMs ?? null,
          bestFluencyScore: gam.bestFluencyScore ?? null,
          bestCombo: gam.bestCombo ?? 0,
          spokenMs: 0,
          accent: defaultAccent('en'),
          level: null,
        },
        es: emptyLangSnapshot('es'),
      };
    }
    return {
      streak: {
        current: doc.current ?? 0,
        longest: doc.longest ?? 0,
        lastActiveDate: doc.lastActiveDate ?? null,
      },
      activeDays: parse<string[]>(doc.activeDays, []),
      gamification: {
        xp: gam.xp ?? 0,
        badges: Array.isArray(gam.badges) ? gam.badges : [],
        quickReps: gam.quickReps ?? 0,
        cleanFillerStreak: gam.cleanFillerStreak ?? 0,
        totalReps: gam.totalReps ?? 0,
      },
      byLang: { en: byLang.en ?? emptyLangSnapshot('en'), es: byLang.es ?? emptyLangSnapshot('es') },
    };
  } catch {
    return null; // 404 (no doc yet) or offline
  }
}

export async function saveProgress(userId: string, p: ProgressSnapshot): Promise<void> {
  if (!isProgressSyncConfigured) return;
  const data = {
    userId,
    current: p.streak.current,
    longest: p.streak.longest,
    lastActiveDate: p.streak.lastActiveDate,
    activeDays: JSON.stringify(p.activeDays),
    gamification: JSON.stringify(p.gamification),
    byLang: JSON.stringify(p.byLang),
  };
  try {
    await databases.updateDocument(DB, COL, userId, data);
  } catch {
    // Assume the doc doesn't exist yet → create it owned by this user.
    try {
      await databases.createDocument(DB, COL, userId, data, [
        Permission.read(Role.user(userId)),
        Permission.update(Role.user(userId)),
        Permission.delete(Role.user(userId)),
      ]);
    } catch {
      // give up silently — local persistence still holds the data
    }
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

/** Merge so neither offline-local nor cloud progress is ever lost. */
/**
 * Delete the user's cloud data: the progress doc (id = userId) plus any
 * server-captured phrasing rows. Best-effort — never throws (used by the
 * "Delete my data" flow, which also wipes local state + recordings).
 */
export async function deleteCloudData(userId: string): Promise<void> {
  if (!userId) return;
  try {
    await databases.deleteDocument(DB, COL, userId);
  } catch {
    // no doc yet / sync not configured — ignore
  }
  const phrasingCol = appwriteConfig.phrasingCollectionId;
  if (phrasingCol) {
    try {
      const res = await databases.listDocuments(DB, phrasingCol, [
        Query.equal('userId', userId),
        Query.limit(100),
      ]);
      for (const d of res.documents) {
        try {
          await databases.deleteDocument(DB, phrasingCol, d.$id);
        } catch {
          // ignore individual failures
        }
      }
    } catch {
      // collection not configured / no rows — ignore
    }
  }
}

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
  if (syncing || !isProgressSyncConfigured) return;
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
