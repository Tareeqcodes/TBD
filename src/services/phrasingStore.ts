import { Query } from 'react-native-appwrite';
import { databases, functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured, isPhrasingConfigured } from '../config/env';
import { audioUriToBase64 } from '../lib/audioFile';
import { getActiveLanguage, type Language } from '../store/useAppStore';
import type { PhrasingMemory } from '../lib/phrasingMemory';

// Client access to the server phrasing store (the account-keyed weakness
// profile). The server writes items during rep grading and owns the spaced-
// repetition schedule; the client reads them here and verifies fixes via the
// analyze-rep `grade_phrase` action. Falls back gracefully when unconfigured —
// the local phrasing memory still works offline.

const { progressDatabaseId: DB, phrasingCollectionId: COL } = appwriteConfig;

// Map a server phrasing document → the store's PhrasingMemory shape (the UI
// reads this everywhere). timesSeen→count, timesCorrect→fixedCount.
function mapDoc(doc: any): PhrasingMemory {
  return {
    said: doc.said ?? '',
    natural: doc.natural ?? '',
    issueType: doc.issueType ?? 'other',
    count: doc.timesSeen ?? 1,
    fixedCount: doc.timesCorrect ?? 0,
    lastSeen: doc.lastSeenAt ?? doc.$updatedAt ?? new Date().toISOString(),
    serverId: doc.$id,
    nextDueAt: doc.nextDueAt,
    status: doc.status,
  };
}

/** Load the user's phrasings for a language (source of truth). [] when off/empty. */
export async function fetchPhrasings(
  userId: string | null,
  language: Language = getActiveLanguage()
): Promise<PhrasingMemory[]> {
  if (!isPhrasingConfigured || !userId) return [];
  try {
    const res = await databases.listDocuments(DB, COL, [
      Query.equal('userId', userId),
      Query.equal('language', language),
      Query.orderDesc('lastSeenAt'),
      Query.limit(100),
    ]);
    return res.documents.map(mapDoc);
  } catch {
    return []; // offline / not configured — the local memory still applies
  }
}

export interface GradePhraseResult {
  status: 'ok' | 'no_speech' | 'rep_limit' | 'error';
  pass?: boolean;
  closeness?: number;
  transcript?: string;
}

// Verify a spoken fix against its target natural phrasing. The server transcribes
// (Whisper), scores similarity, and — when phrasingId is given — advances or
// resets that item's spaced-repetition schedule. Silence never passes.
export async function gradePhrase(args: {
  audioUri: string;
  target: string;
  phrasingId?: string;
  userId?: string | null;
  subscribed?: boolean;
}): Promise<GradePhraseResult> {
  if (!isAppwriteConfigured) return { status: 'error' };
  try {
    const audioBase64 = await audioUriToBase64(args.audioUri);
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        action: 'grade_phrase',
        audioBase64,
        mimeType: 'audio/m4a',
        target: args.target,
        phrasingId: args.phrasingId,
        userId: args.userId ?? null,
        subscribed: !!args.subscribed,
        language: getActiveLanguage(),
      }),
      false
    );
    if (!execution.responseBody) return { status: 'error' };
    return JSON.parse(execution.responseBody) as GradePhraseResult;
  } catch {
    return { status: 'error' };
  }
}
