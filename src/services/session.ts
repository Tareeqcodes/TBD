import { account } from '../lib/appwrite';
import { isAppwriteConfigured } from '../config/env';

// Silently ensure the device has an Appwrite identity — no login screen, ever.
// Reuses the existing anonymous session if one exists, else creates one.
// Returns the userId (or null if Appwrite isn't configured / anonymous auth is
// disabled). The userId lets the backend enforce the daily rep cap per device
// and lets us back up progress to the cloud.
export async function ensureSession(): Promise<string | null> {
  if (!isAppwriteConfigured) return null;
  try {
    const me = await account.get();
    return me.$id;
  } catch {
    try {
      const session = await account.createAnonymousSession();
      return session.userId;
    } catch {
      // Anonymous auth likely not enabled in the Appwrite console.
      return null;
    }
  }
}
