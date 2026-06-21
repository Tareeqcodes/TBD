import * as FileSystem from 'expo-file-system/legacy';
import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import type { DrillMode } from '../store/useAppStore';
import type { RepAnalysis } from '../types/feedback';

interface AnalyzeArgs {
  audioUri: string;
  mode: DrillMode;
  promptText: string;
  userId?: string | null; // wired to Appwrite auth in Build step 2
}

// Send the rep's audio (base64) to the analyze-rep function, which transcribes
// (Whisper) and grades it (Claude). Keys live only in the function.
//
// We deliberately send base64 in the JSON body rather than uploading to Storage
// first: Expo SDK 54+'s global fetch rejects React Native's {uri,name,type}
// FormData parts, which breaks react-native-appwrite's multipart upload.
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
    // Legacy FS API reads the recording's cache URI directly; the new File API
    // sandboxes reads and rejects it with a "missing READ permission" error.
    const audioBase64 = await FileSystem.readAsStringAsync(audioUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        audioBase64,
        mimeType: 'audio/m4a',
        mode,
        promptText,
        userId,
      }),
      false // sync — we want the result back in this call
    );

    if (!execution.responseBody) {
      return { status: 'error', message: 'Empty response from analysis service.' };
    }

    return JSON.parse(execution.responseBody) as RepAnalysis;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Analysis failed.';
    return { status: 'error', message };
  }
}
