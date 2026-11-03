import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase } from '../lib/supabase';
import { isSupabaseConfigured } from '../config/env';
import type { AuthUser, AuthProvider } from '../store/useAppStore';

// Real accounts on Supabase Auth.
//  - Apple: native sheet → signInWithIdToken (no browser).
//  - Google: web OAuth — Supabase opens a browser popup, Google redirects back
//    to the app via the `reflex://` deep link, and we exchange the code for a
//    session. This needs NO native module, NO SHA-1, NO per-platform client IDs
//    (the Google client ID + secret live on Supabase), and works in any build.
WebBrowser.maybeCompleteAuthSession();

// A sentinel the UI special-cases to stay silent when the user backs out.
export const AUTH_CANCELLED = 'cancelled';

// Supabase user → the app's AuthUser shape.
function toAuthUser(user: any, provider?: AuthProvider): AuthUser {
  const prov = (provider ?? user?.app_metadata?.provider) as string | undefined;
  return {
    id: user.id,
    name: user?.user_metadata?.full_name ?? user?.user_metadata?.name ?? null,
    email: user?.email ?? null,
    provider: prov === 'apple' || prov === 'google' ? prov : null,
  };
}

/**
 * The live signed-in account, or null if there's no session. Reads the session
 * from local storage (no network), so a returning user is never signed out just
 * for being offline — Supabase refreshes the token in the background.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured) return null;
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  return user ? toAuthUser(user) : null;
}

// Turn the redirect URL (reflex://auth/callback?code=… or …#access_token=…) into
// a live session. Supports both the PKCE (code) and implicit (token) flows.
async function completeSessionFromUrl(url: string): Promise<AuthUser> {
  const { queryParams } = Linking.parse(url);
  const code = queryParams?.code as string | undefined;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) throw new Error(error?.message || 'Google sign-in failed.');
    return toAuthUser(data.user, 'google');
  }
  // Implicit flow — tokens in the URL fragment.
  const fragment = url.includes('#') ? url.split('#')[1] : '';
  const fp = new URLSearchParams(fragment);
  const access_token = fp.get('access_token') ?? (queryParams?.access_token as string | undefined);
  const refresh_token = fp.get('refresh_token') ?? (queryParams?.refresh_token as string | undefined);
  if (access_token && refresh_token) {
    const { data, error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error || !data.user) throw new Error(error?.message || 'Google sign-in failed.');
    return toAuthUser(data.user, 'google');
  }
  throw new Error('Google sign-in did not complete.');
}

/**
 * Google sign-in (web OAuth popup). No native module — Supabase builds the
 * Google URL, we open it in a secure browser session, and complete the session
 * from the redirect back into the app.
 */
export async function signInWithGoogle(): Promise<AuthUser> {
  if (!isSupabaseConfigured) throw new Error('Supabase isn’t configured.');
  const redirectTo = Linking.createURL('auth/callback');

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error || !data?.url) throw new Error(error?.message || 'Could not start Google sign-in.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type === 'cancel' || result.type === 'dismiss') throw new Error(AUTH_CANCELLED);
  if (result.type !== 'success' || !result.url) throw new Error('Google sign-in was interrupted.');

  return completeSessionFromUrl(result.url);
}

/**
 * Apple sign-in (native iOS sheet). expo-apple-authentication returns an
 * identity token (JWT) which Supabase verifies against the app's bundle ID.
 * Apple only returns the user's name on the FIRST sign-in, so we persist it.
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

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: identityToken,
  });
  if (error || !data.user) throw new Error(error?.message || 'Apple sign-in failed.');

  if (fullName && !data.user.user_metadata?.full_name) {
    await supabase.auth.updateUser({ data: { full_name: fullName } }).catch(() => {});
  }

  return {
    id: data.user.id,
    name: data.user.user_metadata?.full_name || fullName || null,
    email: data.user.email || credential.email || null,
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
  try {
    await supabase.auth.signOut();
  } catch {
    // no active session — ignore
  }
}
