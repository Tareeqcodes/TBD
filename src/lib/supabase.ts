import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { supabaseConfig } from '../config/env';

// Single shared Supabase client for the app. Sessions persist in AsyncStorage
// and auto-refresh, so a returning user stays signed in without a network round
// trip at launch (getSession() reads locally) — this is what replaces the old
// Appwrite account.get() validation and its offline-logout edge case.
//
// detectSessionInUrl is false: this is a native app, not a web page, so there's
// no URL fragment to parse. We sign in with native ID tokens (Apple/Google), so
// there is no OAuth browser redirect to catch either.
export const supabase = createClient(supabaseConfig.url, supabaseConfig.anonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});
