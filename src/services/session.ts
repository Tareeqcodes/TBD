import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import { OAuthProvider } from 'react-native-appwrite';
import { account, functions } from '../lib/appwrite';
import { appwriteConfig, isAppwriteConfigured } from '../config/env';
import type { AuthUser } from '../store/useAppStore';

// Real accounts (Apple + Google). There is no anonymous session anymore — the
// app requires sign-in. userId comes from the signed-in Appwrite account and is
// used by the backend for per-user caps and cloud progress.

// Finishes any OAuth session the app was cold-started to complete.
WebBrowser.maybeCompleteAuthSession();

// A sentinel the UI can special-case to stay silent when the user backs out.
export const AUTH_CANCELLED = 'cancelled';

/**
 * The live signed-in account, or null if there's genuinely no valid session.
 * Throws on an inconclusive failure (offline / timeout / server error) so the
 * caller can keep a persisted identity instead of signing the user out — only a
 * 401 means "no session".
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  if (!isAppwriteConfigured) return null;
  try {
    const me = await account.get();
    return { id: me.$id, name: me.name || null, email: me.email || null, provider: null };
  } catch (e: any) {
    if (e?.code === 401) return null; // definitively signed out
    throw e; // network/offline/other — don't treat as "no session"
  }
}

/**
 * Google sign-in (web OAuth). react-native-appwrite can't complete
 * createOAuth2Session on RN (no deep-link handling), so we use the token flow:
 * open the provider URL in a browser, catch the appwrite redirect back into the
 * app, and exchange the userId+secret for a session.
 */
export async function signInWithGoogle(): Promise<AuthUser> {
  const redirectUri = Linking.createURL('/');
  const url = account.createOAuth2Token({
    provider: OAuthProvider.Google,
    success: redirectUri,
    failure: redirectUri,
  });
  if (!url) throw new Error('Could not start Google sign-in.');

  const result = await WebBrowser.openAuthSessionAsync(url.toString(), redirectUri);
  if (result.type === 'cancel' || result.type === 'dismiss') throw new Error(AUTH_CANCELLED);
  if (result.type !== 'success' || !result.url) throw new Error('Google sign-in was interrupted.');

  const { queryParams } = Linking.parse(result.url);
  const userId = queryParams?.userId as string | undefined;
  const secret = queryParams?.secret as string | undefined;
  if (!userId || !secret) throw new Error('Google sign-in did not complete.');

  await account.createSession(userId, secret);
  const me = await account.get();
  return { id: me.$id, name: me.name || null, email: me.email || null, provider: 'google' };
}

/**
 * Apple sign-in (native iOS sheet). expo-apple-authentication returns an
 * identity token (JWT); the analyze-rep function verifies it against Apple's
 * public keys and mints an Appwrite session token, which we exchange for a
 * session. Apple only returns the user's name/email on the FIRST sign-in.
 */
export async function signInWithApple(): Promise<AuthUser> {
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
    });
  } catch (e: any) {
    if (e?.code === 'ERR_REQUEST_CANCELED') throw new Error(AUTH_CANCELLED);
    throw e;
  }

  const identityToken = credential.identityToken;
  if (!identityToken) throw new Error('Apple did not return an identity token.');
  const fullName = credential.fullName
    ? [credential.fullName.givenName, credential.fullName.familyName].filter(Boolean).join(' ')
    : '';

  const exec = await functions.createExecution(
    appwriteConfig.analyzeFunctionId,
    JSON.stringify({
      action: 'apple_session',
      identityToken,
      fullName,
      email: credential.email ?? '',
    }),
    false
  );
  const parsed = JSON.parse(exec.responseBody || '{}');
  if (parsed.status !== 'ok' || !parsed.userId || !parsed.secret) {
    throw new Error(parsed.message || 'Apple sign-in failed.');
  }

  await account.createSession(parsed.userId, parsed.secret);
  const me = await account.get();
  return {
    id: me.$id,
    name: me.name || fullName || null,
    email: me.email || credential.email || null,
    provider: 'apple',
  };
}

/** Whether the native Apple sheet is available (iOS only). */
export async function isAppleAuthAvailable(): Promise<boolean> {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** End the current session (sign out / delete-my-data). Best-effort. */
export async function signOut(): Promise<void> {
  if (!isAppwriteConfigured) return;
  try {
    await account.deleteSession('current');
  } catch {
    // no active session — ignore
  }
}
