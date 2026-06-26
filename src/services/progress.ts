import { Permission, Role } from 'react-native-appwrite';
import { databases } from '../lib/appwrite';
import { appwriteConfig, isProgressSyncConfigured } from '../config/env';
import { useAppStore, type StreakState, type GamificationSnapshot } from '../store/useAppStore';

// Cloud backup of progress, keyed by the (anonymous) userId. One document per
// user, document id = userId for O(1) upsert. Local persistence stays the
// offline-first cache; the cloud doc is the durable source of truth.

export interface ProgressSnapshot {
  streak: StreakState;
  bestReflexMs: number | null;
  scoreHistory: number[];
  activeDays: string[];
  gamification: GamificationSnapshot;
}

const EMPTY_GAMIFICATION: GamificationSnapshot = {
  xp: 0,
  badges: [],
  bestFluencyScore: null,
  bestCombo: 0,
  quickReps: 0,
  cleanFillerStreak: 0,
  reflexHistory: [],
  totalReps: 0,
};

const { progressDatabaseId: DB, progressCollectionId: COL } = appwriteConfig;

export async function loadProgress(userId: string): Promise<ProgressSnapshot | null> {
  if (!isProgressSyncConfigured) return null;
  try {
    const doc: any = await databases.getDocument(DB, COL, userId);
    return {
      streak: {
        current: doc.current ?? 0,
        longest: doc.longest ?? 0,
        lastActiveDate: doc.lastActiveDate ?? null,
      },
      bestReflexMs: doc.bestReflexMs ?? null,
      scoreHistory: doc.scoreHistory ? JSON.parse(doc.scoreHistory) : [],
      activeDays: doc.activeDays ? JSON.parse(doc.activeDays) : [],
      gamification: doc.gamification
        ? { ...EMPTY_GAMIFICATION, ...JSON.parse(doc.gamification) }
        : EMPTY_GAMIFICATION,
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
    bestReflexMs: p.bestReflexMs,
    scoreHistory: JSON.stringify(p.scoreHistory),
    activeDays: JSON.stringify(p.activeDays),
    gamification: JSON.stringify(p.gamification),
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
    bestFluencyScore: maxNullable(a.bestFluencyScore, b.bestFluencyScore),
    bestCombo: Math.max(a.bestCombo, b.bestCombo),
    quickReps: Math.max(a.quickReps, b.quickReps),
    cleanFillerStreak: Math.max(a.cleanFillerStreak, b.cleanFillerStreak),
    reflexHistory: a.reflexHistory.length >= b.reflexHistory.length ? a.reflexHistory : b.reflexHistory,
    totalReps: Math.max(a.totalReps, b.totalReps),
  };
}

/** Merge so neither offline-local nor cloud progress is ever lost. */
export function mergeProgress(local: ProgressSnapshot, cloud: ProgressSnapshot): ProgressSnapshot {
  const localDate = local.streak.lastActiveDate ?? '';
  const cloudDate = cloud.streak.lastActiveDate ?? '';
  const base = cloudDate > localDate ? cloud.streak : local.streak;
  return {
    streak: {
      current: base.current,
      lastActiveDate: base.lastActiveDate,
      longest: Math.max(local.streak.longest, cloud.streak.longest),
    },
    bestReflexMs: minNullable(local.bestReflexMs, cloud.bestReflexMs),
    scoreHistory:
      local.scoreHistory.length >= cloud.scoreHistory.length
        ? local.scoreHistory
        : cloud.scoreHistory,
    activeDays: Array.from(new Set([...local.activeDays, ...cloud.activeDays])).sort(),
    gamification: mergeGamification(local.gamification, cloud.gamification),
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
      state.bestReflexMs !== prev.bestReflexMs ||
      state.scoreHistory !== prev.scoreHistory ||
      state.activeDays !== prev.activeDays ||
      state.xp !== prev.xp ||
      state.badges !== prev.badges ||
      state.bestFluencyScore !== prev.bestFluencyScore ||
      state.bestCombo !== prev.bestCombo;
    if (!changed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      saveProgress(userId, snapshotFromState());
    }, 1500);
  });
}

function snapshotFromState(): ProgressSnapshot {
  const s = useAppStore.getState();
  return {
    streak: s.streak,
    bestReflexMs: s.bestReflexMs,
    scoreHistory: s.scoreHistory,
    activeDays: s.activeDays,
    gamification: {
      xp: s.xp,
      badges: s.badges,
      bestFluencyScore: s.bestFluencyScore,
      bestCombo: s.bestCombo,
      quickReps: s.quickReps,
      cleanFillerStreak: s.cleanFillerStreak,
      reflexHistory: s.reflexHistory,
      totalReps: s.totalReps,
    },
  };
}
