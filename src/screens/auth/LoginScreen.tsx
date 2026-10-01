import React, { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppText, Icon, useToast } from '../../components';
import { fonts, spacing } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import { signInWithApple, signInWithGoogle, AUTH_CANCELLED } from '../../services/session';
import { initAfterAuth } from '../../services/appBootstrap';
import { logEvent } from '../../services/analytics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

// Fixed "focus-surface" palette from the design (cream, ink) — like the drill
// screens, this entry surface doesn't follow light/dark.
const PAPER = '#FDFBF4';
const INK = '#171512';
const CREAM = '#FDFBF4';
const FAINT = '#6B665C';
const LIME = '#C8F04A';

// Sign-in gate (design 11 / 11b). First-time users see the "Reflex Learn." value
// prop; a returning user (remembered name) sees the "¿Seguimos?" welcome-back
// with their profile. Apple (iOS) + Google. Mandatory — no skip.
export function LoginScreen(_props: Props) {
  const showToast = useToast();
  const setAuthUser = useAppStore((s) => s.setAuthUser);
  // We use the persisted session flag only to switch the greeting — no PII shown.
  const returning = useAppStore((s) => s.userName != null);

  const [busy, setBusy] = useState<null | 'apple' | 'google'>(null);
  // Login is mandatory, so a failed attempt must never be a silent dead-end —
  // we surface a persistent, retryable message (the buttons themselves retry).
  const [failed, setFailed] = useState(false);

  const runSignIn = async (provider: 'apple' | 'google', fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(provider);
    setFailed(false);
    try {
      const user = await fn();
      setAuthUser(user);
      logEvent('sign_in', { provider });
      await initAfterAuth(user.id);
    } catch (e: any) {
      if (e?.message !== AUTH_CANCELLED) {
        setFailed(true);
        showToast("Couldn't sign you in. Please try again.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      {/* Brand lockup */}
      <View style={styles.brand}>
        <View style={styles.dot} />
        <AppText style={styles.wordmark}>Reflex</AppText>
      </View>

      {/* Body — anchored to the bottom, above the buttons */}
      <View style={styles.body}>
        <AppText style={styles.overline}>SIGN IN</AppText>
        <AppText style={styles.headline}>{returning ? 'Welcome back.' : 'Reflex Learn.'}</AppText>
      </View>

      {/* Buttons */}
      <View style={styles.actions}>
        {Platform.OS === 'ios' ? (
          <Pressable
            onPress={() => runSignIn('apple', signInWithApple)}
            disabled={!!busy}
            accessibilityRole="button"
            accessibilityLabel="Continue with Apple"
            accessibilityState={{ disabled: !!busy, busy: busy === 'apple' }}
            style={({ pressed }) => [styles.btn, styles.appleBtn, pressed && styles.pressed, !!busy && styles.dim]}
          >
            {busy === 'apple' ? (
              <ActivityIndicator color={CREAM} />
            ) : (
              <>
                <AppleLogo />
                <AppText style={[styles.btnLabel, { color: CREAM }]}>Continue with Apple</AppText>
              </>
            )}
          </Pressable>
        ) : null}

        <Pressable
          onPress={() => runSignIn('google', signInWithGoogle)}
          disabled={!!busy}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          accessibilityState={{ disabled: !!busy, busy: busy === 'google' }}
          style={({ pressed }) => [styles.btn, styles.googleBtn, pressed && styles.pressed, !!busy && styles.dim]}
        >
          {busy === 'google' ? (
            <ActivityIndicator color={INK} />
          ) : (
            <>
              <GoogleLogo />
              <AppText style={[styles.btnLabel, { color: INK }]}>Continue with Google</AppText>
            </>
          )}
        </Pressable>

        {failed ? (
          <AppText style={styles.errorLine}>
            Couldn't reach the server. Check your connection and tap a button above to try again.
          </AppText>
        ) : (
          <View style={styles.fineRow}>
            <Icon name="lock" size={13} color={FAINT} />
            <AppText style={styles.fine}>Your voice never leaves this phone.</AppText>
          </View>
        )}
      </View>
    </SafeAreaView>
  );
}

// Apple logo (design path, viewBox 0 0 24 24).
function AppleLogo({ size = 19 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={CREAM}
        d="M16.365 1.43c0 1.14-.493 2.27-1.177 3.08-.744.9-1.99 1.57-2.987 1.57-.12 0-.23-.02-.3-.03-.01-.06-.04-.22-.04-.39 0-1.15.572-2.27 1.206-2.98.804-.94 2.142-1.64 3.248-1.68.03.13.05.28.05.43zm4.565 15.71c-.03.07-.463 1.58-1.518 3.12-.945 1.34-1.94 2.71-3.43 2.71-1.517 0-1.9-.88-3.63-.88-1.698 0-2.302.91-3.67.91-1.377 0-2.332-1.26-3.428-2.8-1.287-1.82-2.323-4.63-2.323-7.28 0-4.28 2.797-6.55 5.552-6.55 1.448 0 2.675.95 3.6.95.865 0 2.222-1.01 3.902-1.01.613 0 2.886.06 4.374 2.19-.13.09-2.383 1.37-2.383 4.19 0 3.26 2.854 4.42 2.955 4.45z"
      />
    </Svg>
  );
}

// Google "G" logo (4-color, viewBox 0 0 48 48).
function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#4285F4" d="M45.12 24.5c0-1.56-.14-3.06-.4-4.5H24v8.51h11.84c-.51 2.75-2.06 5.08-4.39 6.64v5.52h7.11c4.16-3.83 6.56-9.47 6.56-16.17z" />
      <Path fill="#34A853" d="M24 46c5.94 0 10.92-1.97 14.56-5.33l-7.11-5.52c-1.97 1.32-4.49 2.1-7.45 2.1-5.73 0-10.58-3.87-12.31-9.07H4.34v5.7C7.96 41.07 15.4 46 24 46z" />
      <Path fill="#FBBC05" d="M11.69 28.18C11.25 26.86 11 25.45 11 24s.25-2.86.69-4.18v-5.7H4.34C2.85 17.09 2 20.45 2 24s.85 6.91 2.34 9.88l7.35-5.7z" />
      <Path fill="#EA4335" d="M24 10.75c3.23 0 6.13 1.11 8.41 3.29l6.31-6.31C34.91 4.18 29.93 2 24 2 15.4 2 7.96 6.93 4.34 14.12l7.35 5.7c1.73-5.2 6.58-9.07 12.31-9.07z" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: PAPER,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: LIME,
    // Soft glow, per design.
    shadowColor: LIME,
    shadowOpacity: 0.55,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  wordmark: { fontFamily: fonts.extrabold, fontSize: 15, letterSpacing: -0.3, color: INK },

  body: { flex: 1, justifyContent: 'flex-end', paddingBottom: 8 },
  overline: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2, color: FAINT },
  headline: {
    fontFamily: fonts.extrabold,
    fontSize: 48,
    letterSpacing: -2,
    lineHeight: 49,
    color: INK,
    marginTop: 14,
  },
  // Buttons.
  actions: { paddingTop: 24, gap: 11 },
  btn: {
    height: 58,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    gap: 12,
  },
  appleBtn: { backgroundColor: INK },
  googleBtn: { backgroundColor: PAPER, borderWidth: 1.5, borderColor: INK },
  // Center the label across the whole button while the logo sits left (design trick).
  btnLabel: { flex: 1, textAlign: 'center', marginLeft: -31, fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.2 },
  pressed: { opacity: 0.85 },
  dim: { opacity: 0.5 },

  fineRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 14 },
  fine: { fontFamily: fonts.regular, fontSize: 12.5, color: FAINT },
  errorLine: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 17,
    color: '#C2432A',
    textAlign: 'center',
    marginTop: 2,
  },
});
