import { functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import type { DrillMode } from '../store/useAppStore';
import type { RepAnalysis } from '../types/feedback';

interface AnalyzeArgs {
  audioUri: string;
  mode: DrillMode;
  promptText: string;
  userId?: string | null; // anonymous session id (lets the backend cap apply)
  subscribed?: boolean; // paid users skip the daily cap
}

// Read a local file:// recording into base64 via React Native's native XHR +
// FileReader. We avoid expo-file-system here on purpose: in Expo Go the JS FS
// APIs are scoped to a sub-folder and reject the recorder's cache/Audio path
// ("missing READ permission"), while native XHR reads it fine.
function audioUriToBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', uri, true);
    xhr.responseType = 'blob';
    xhr.onload = () => {
      // file:// reads report status 0 on success in React Native.
      if (xhr.status !== 0 && (xhr.status < 200 || xhr.status >= 300)) {
        reject(new Error(`Could not read recording (${xhr.status}).`));
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = String(reader.result); // data:<mime>;base64,XXXX
        const comma = result.indexOf(',');
        resolve(comma >= 0 ? result.slice(comma + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not encode recording.'));
      reader.readAsDataURL(xhr.response as Blob);
    };
    xhr.onerror = () => reject(new Error('Could not read recording.'));
    xhr.send();
  });
}

// Send the rep's audio (base64) to the analyze-rep function, which transcribes
// (Whisper) and grades it (Claude). Keys live only in the function.
export async function analyzeRep({
  audioUri,
  mode,
  promptText,
  userId = null,
  subscribed = false,
}: AnalyzeArgs): Promise<RepAnalysis> {
  if (!isAppwriteConfigured) {
    return {
      status: 'error',
      message:
        'Appwrite isn’t configured yet — fill the IDs in app.json (extra) and deploy the analyze-rep function.',
    };
  }

  try {
    const audioBase64 = await audioUriToBase64(audioUri);

    const execution = await functions.createExecution(
      appwriteConfig.analyzeFunctionId,
      JSON.stringify({
        audioBase64,
        mimeType: 'audio/m4a',
        mode,
        promptText,
        userId,
        subscribed,
      }),
      false // sync — we want the result back in this call
    );

    if (!execution.responseBody) {
      return {
        status: 'error',
        message: `No body (exec status=${execution.status}, http=${execution.responseStatusCode}). A "failed" status = the function crashed or timed out — check its Executions log.`,
      };
    }

    return JSON.parse(execution.responseBody) as RepAnalysis;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Analysis failed.';
    return { status: 'error', message };
  }
}
