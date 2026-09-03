import * as FileSystem from 'expo-file-system/legacy';
import { audioUriToBase64 } from '../lib/audioFile';
import { useAppStore } from '../store/useAppStore';

// Recordings are written to the app CACHE, which the OS can evict under storage
// pressure — so Before/After comparisons would silently break over time. We copy
// each scored rep's audio into the permanent DOCUMENT directory and store that
// durable path in the rep log instead. (We read the cache file via native XHR
// because Expo Go sandboxes JS reads of the recorder's path; we write via the
// legacy FS, which can write into the document directory.)

const DIR = (FileSystem.documentDirectory ?? '') + 'reps/';

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
}

/** Copy a cache recording to durable storage; returns the new uri (or the
 *  original on any failure — never blocks the rep from completing). */
export async function persistRecording(uri: string): Promise<string> {
  if (!FileSystem.documentDirectory) return uri;
  try {
    await ensureDir();
    const base64 = await audioUriToBase64(uri);
    const id = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    const dest = `${DIR}${id}.m4a`;
    await FileSystem.writeAsStringAsync(dest, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return dest;
  } catch {
    return uri; // fall back to the cache uri
  }
}

/** Delete saved recordings no longer referenced by the (capped) rep log, so the
 *  reps/ directory stays bounded. Safe to call any time after reps are logged. */
export async function pruneOrphanRecordings(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  try {
    const info = await FileSystem.getInfoAsync(DIR);
    if (!info.exists) return;
    const files = await FileSystem.readDirectoryAsync(DIR);
    // Keep recordings referenced by ANY language's repLog.
    const byLang = useAppStore.getState().byLang;
    const allUris = Object.values(byLang).flatMap((lp) => lp.repLog.map((r) => r.audioUri));
    const keep = new Set(
      allUris
        .filter((u): u is string => !!u && u.startsWith(DIR))
        .map((u) => u.slice(DIR.length))
    );
    for (const f of files) {
      if (!keep.has(f)) {
        await FileSystem.deleteAsync(DIR + f, { idempotent: true });
      }
    }
  } catch {
    // best-effort cleanup
  }
}

/** Delete EVERY saved recording (the "Delete my data" flow). Best-effort. */
export async function clearAllRecordings(): Promise<void> {
  if (!FileSystem.documentDirectory) return;
  try {
    await FileSystem.deleteAsync(DIR, { idempotent: true });
  } catch {
    // best-effort
  }
}
