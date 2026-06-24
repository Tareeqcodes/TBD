import { Permission, Role } from 'react-native-appwrite';
import { databases } from '../lib/appwrite';
import { appwriteConfig, isProgressSyncConfigured } from '../config/env';
import { useAppStore, type StreakState } from '../store/useAppStore';

// Cloud backup of progress, keyed by the (anonymous) userId. One document per
// user, document id = userId for O(1) upsert. Local persistence stays the
// offline-first cache; the cloud doc is the durable source of truth.

export interface ProgressSnapshot {
  streak: StreakState;
  bestReflexMs: number | null;
  scoreHistory: number[];
  activeDays: string[];
}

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
    // Union of practiced days, so neither side loses heatmap history.
    activeDays: Array.from(new Set([...local.activeDays, ...cloud.activeDays])).sort(),
  };
}

let syncing = false;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Push progress changes to the cloud (debounced). Call once after bootstrap. */
export function startProgressSync(userId: string): void {
  if (syncing || !isProgressSyncConfigured) return;
  syncing = true;
  useAppStore.subscribe((state, prev) => {
    if (
      state.streak === prev.streak &&
      state.bestReflexMs === prev.bestReflexMs &&
      state.scoreHistory === prev.scoreHistory &&
      state.activeDays === prev.activeDays
    ) {
      return;
    }
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      saveProgress(userId, {
        streak: state.streak,
        bestReflexMs: state.bestReflexMs,
        scoreHistory: state.scoreHistory,
        activeDays: state.activeDays,
      });
    }, 1500);
  });
}
