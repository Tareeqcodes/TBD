import Constants from 'expo-constants';

// Non-secret Appwrite config (project/bucket/function IDs are safe on the client).
// The OpenAI + Anthropic API keys live ONLY in the Appwrite Function's
// environment — never here, never in the app bundle.
const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string>;

const filled = (v: string) => !!v && !v.startsWith('REPLACE_WITH');

/**
 * True inside Expo Go, where native modules (LiveKit/WebRTC) aren't available.
 * The live-session factory uses this to stay on the mock adapter in Go and only
 * load the real LiveKit transport in a dev/production build.
 */
export const isExpoGo = Constants.executionEnvironment === 'storeClient';

export const appwriteConfig = {
  endpoint: extra.appwriteEndpoint ?? 'https://cloud.appwrite.io/v1',
  projectId: extra.appwriteProjectId ?? '',
  audioBucketId: extra.appwriteAudioBucketId ?? '',
  analyzeFunctionId: extra.appwriteAnalyzeFunctionId ?? '',
  // Premium TTS (ElevenLabs) proxy + cache. Optional — falls back to device TTS.
  ttsFunctionId: extra.appwriteTtsFunctionId ?? '',
  // Cloud progress backup (optional — local persistence works without it).
  progressDatabaseId: extra.appwriteProgressDatabaseId ?? '',
  progressCollectionId: extra.appwriteProgressCollectionId ?? '',
  // Product analytics events (optional — same database as progress).
  eventsCollectionId: extra.appwriteEventsCollectionId ?? '',
  // Phrasing-collection review items (same database as progress). Written
  // server-side by analyze-rep; read by the client from Phase 2b on.
  phrasingCollectionId: extra.appwritePhrasingCollectionId ?? '',
};

/** True once the placeholders in app.json have been filled with real IDs. */
export const isAppwriteConfigured =
  filled(appwriteConfig.projectId) && filled(appwriteConfig.analyzeFunctionId);

/** True once the premium-voice (/tts) function is wired up. */
export const isTtsConfigured =
  filled(appwriteConfig.projectId) && filled(appwriteConfig.ttsFunctionId);

/**
 * True once live rehearsal is ready to use the REAL LiveKit transport. The token
 * is minted by the analyze-rep function's `mint_live_token` action, so there's
 * no separate function id — instead this is an explicit "backend is ready"
 * switch. Set `liveRehearsalEnabled: "true"` in app.json extra only after the
 * LiveKit env vars are set on the analyze-rep function AND you're on a dev build.
 * Until then the app stays on the mock live session.
 */
export const isLiveConfigured =
  filled(appwriteConfig.projectId) &&
  filled(appwriteConfig.analyzeFunctionId) &&
  extra.liveRehearsalEnabled === 'true';

/** True once the cloud progress collection IDs are filled in. */
export const isProgressSyncConfigured =
  filled(appwriteConfig.progressDatabaseId) &&
  filled(appwriteConfig.progressCollectionId);

/** True once the analytics events collection is configured. */
export const isAnalyticsConfigured =
  filled(appwriteConfig.progressDatabaseId) && filled(appwriteConfig.eventsCollectionId);

/** True once the phrasing-collection review collection is configured. */
export const isPhrasingConfigured =
  filled(appwriteConfig.progressDatabaseId) && filled(appwriteConfig.phrasingCollectionId);
