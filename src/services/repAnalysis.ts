import { File } from 'expo-file-system';
import { ID } from 'react-native-appwrite';
import { storage, functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import type { DrillMode } from '../store/useAppStore';
import type { RepAnalysis } from '../types/feedback';

interface AnalyzeArgs {
  audioUri: string;
  mode: DrillMode;
  promptText: string;
  userId?: string | null; // wired to Appwrite auth in Build step 2
}

// Upload the rep's audio to Appwrite Storage, then ask the analyze-rep function
// to transcribe (Whisper) and grade it (Claude). Keys live only in the function.
export async function analyzeRep({
  audioUri,
  mode,
  promptText,
  userId = null,
}: AnalyzeArgs): Promise<RepAnalysis> {
  if (!isAppwriteConfigured) {
    return {
      status: 'error',
      message:
        'Appwrite isn’t configured yet — fill the IDs in app.json (extra) and deploy the analyze-rep function.',
    };
  }

  try {
    // 1. Upload the local recording to Storage.
    const size = new File(audioUri).size ?? 0;
    const uploaded = await storage.createFile(
      appwriteConfig.audioBucketId,
      ID.unique(),
      { name: `rep-${Date.now()}.m4a`, type: 'audio/m4a', size, uri: audioUri }
    );

    // 2. Run the backend pipeline (Whisper → Claude), synchronously.
    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({ fileId: uploaded.$id, mode, promptText, userId }),
      false // sync — we want the result back in this call
    );

    if (!execution.responseBody) {
      return { status: 'error', message: 'Empty response from analysis service.' };
    }

    const parsed = JSON.parse(execution.responseBody) as RepAnalysis;
    return parsed;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Analysis failed.';
    return { status: 'error', message };
  }
}
