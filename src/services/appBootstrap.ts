import { useAppStore } from '../store/useAppStore';
import { loadProgress, saveProgress, mergeProgress, startProgressSync, localSnapshot } from './progress';
import { fetchPhrasings } from './phrasingStore';
import { initPurchases } from './purchases';
import { logEvent } from './analytics';

// Work that runs once a real user identity is known — at app launch for an
// already-signed-in user, and right after a fresh Apple/Google sign-in. Wires
// RevenueCat to the account, reconciles local ↔ cloud progress (so nothing is
// lost when a returning user signs in on a device that already has local data),
// and starts the debounced cloud sync. Idempotent enough to call once per auth.
export async function initAfterAuth(userId: string): Promise<void> {
  const store = useAppStore.getState();
  store.setUserId(userId);
  logEvent('app_open');
  // Configure RevenueCat with the now-known userId + sync Pro entitlement
  // (no-op in Expo Go / until an API key is set).
  initPurchases();

  const local = localSnapshot();
  const cloud = await loadProgress(userId);
  if (cloud) {
    const merged = mergeProgress(local, cloud);
    useAppStore.getState().hydrateProgress(merged);
    saveProgress(userId, merged);
  } else {
    saveProgress(userId, local);
  }
  startProgressSync(userId);

  // Pull the account's weakness profile (phrasings) so the Phrasebook + spaced
  // review reflect this user on every device. Best-effort — local memory stands
  // in when the server store isn't configured or is offline.
  const phrasings = await fetchPhrasings(userId);
  if (phrasings.length > 0) useAppStore.getState().hydratePhrasings(phrasings);
}

/**
 * Refresh the phrasing profile from the server. Gated on the `phrasingsDirty`
 * flag so a plain Home focus is a no-op unless a session actually changed the
 * phrasings — no redundant reads on idle tab-switching. Pass `{ force: true }`
 * for events that must resync regardless (e.g. a language switch).
 */
export async function refreshPhrasings(opts?: { force?: boolean }): Promise<void> {
  const { userId, phrasingsDirty, hydratePhrasings, clearPhrasingsDirty } = useAppStore.getState();
  if (!userId) return;
  if (!opts?.force && !phrasingsDirty) return;
  const phrasings = await fetchPhrasings(userId);
  if (phrasings.length > 0) hydratePhrasings(phrasings);
  else clearPhrasingsDirty(); // nothing came back — don't keep retrying every focus
}
