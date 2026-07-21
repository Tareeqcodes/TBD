import { isExpoGo, isLiveConfigured } from '../../config/env';
import type { LiveSession, LiveSessionCallbacks, LiveSessionConfig } from './types';
import { createMockLiveSession } from './mockLiveSession';

export * from './types';

// Real LiveKit transport needs the native WebRTC module (dev build) AND a
// deployed token function. In Expo Go, or before the backend is wired, we stay
// on the mock — which runs anywhere.
function canUseLiveKit(): boolean {
  return !isExpoGo && isLiveConfigured;
}

// The single place that decides which transport backs a live rehearsal. Callers
// (useLiveSession → LiveRehearsalScreen) never change regardless of which one
// runs.
export function createLiveSession(
  config: LiveSessionConfig,
  callbacks: LiveSessionCallbacks
): LiveSession {
  if (canUseLiveKit()) {
    try {
      // Lazy require: the native LiveKit/WebRTC module is only evaluated here,
      // in a dev build — it is never loaded in Expo Go (canUseLiveKit is false
      // there), so Stage 0's mock keeps working in Go.
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { createLiveKitSession } = require('./livekitLiveSession') as typeof import('./livekitLiveSession');
      return createLiveKitSession(config, callbacks);
    } catch {
      // Native module missing / failed to load → degrade gracefully to mock.
      return createMockLiveSession(config, callbacks);
    }
  }
  return createMockLiveSession(config, callbacks);
}
