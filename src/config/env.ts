import Constants from 'expo-constants';

// Non-secret Appwrite config (project/bucket/function IDs are safe on the client).
// The OpenAI + Anthropic API keys live ONLY in the Appwrite Function's
// environment — never here, never in the app bundle.
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

export const appwriteConfig = {
  endpoint: extra.appwriteEndpoint ?? 'https://cloud.appwrite.io/v1',
  projectId: extra.appwriteProjectId ?? '',
  audioBucketId: extra.appwriteAudioBucketId ?? '',
  analyzeFunctionId: extra.appwriteAnalyzeFunctionId ?? '',
};

/** True once the placeholders in app.json have been filled with real IDs. */
export const isAppwriteConfigured =
  !!appwriteConfig.projectId &&
  !appwriteConfig.projectId.startsWith('REPLACE_WITH') &&
  !!appwriteConfig.audioBucketId &&
  !appwriteConfig.audioBucketId.startsWith('REPLACE_WITH') &&
  !!appwriteConfig.analyzeFunctionId &&
  !appwriteConfig.analyzeFunctionId.startsWith('REPLACE_WITH');
