import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Screen, AppText, Icon, useToast } from '../../components';
import { colors, fonts, radius, spacing, stickerShadow, useThemedStyles } from '../../theme';
import { useAppStore } from '../../store/useAppStore';
import {
  signInWithApple,
  signInWithGoogle,
  isAppleAuthAvailable,
  AUTH_CANCELLED,
} from '../../services/session';
import { initAfterAuth } from '../../services/appBootstrap';
import { logEvent } from '../../services/analytics';
import type { RootStackParamList } from '../../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;

// Sign-in gate (design 11 / 11a / 11b). Cream, minimal. Apple (native sheet,
// iOS) + Google (web OAuth). Mandatory — no skip. A returning user (remembered
// name) gets a "welcome back" treatment; a first-time user gets the value prop.
export function LoginScreen(_props: Props) {
  const styles = useThemedStyles(makeStyles);
  const showToast = useToast();
  const setAuthUser = useAppStore((s) => s.setAuthUser);
  const rememberedName = useAppStore((s) => s.userName);
  const returning = !!rememberedName;

  const [appleAvailable, setAppleAvailable] = useState(false);
  const [busy, setBusy] = useState<null | 'apple' | 'google'>(null);

  useEffect(() => {
    let active = true;
    isAppleAuthAvailable().then((ok) => {
      if (active) setAppleAvailable(ok && Platform.OS === 'ios');
    });
    return () => {
      active = false;
    };
  }, []);

  // Gentle breathe on the lime mark.
  const breathe = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1700, useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] });

  const runSignIn = async (provider: 'apple' | 'google', fn: () => Promise<any>) => {
    if (busy) return;
    setBusy(provider);
    try {
      const user = await fn();
      setAuthUser(user);
      logEvent('sign_in', { provider });
      // The navigator switches to Main once userId is set; kick off cloud sync.
      await initAfterAuth(user.id);
    } catch (e: any) {
      if (e?.message !== AUTH_CANCELLED) {
        showToast("Couldn't sign you in. Please try again.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen>
      <View style={styles.body}>
        <Animated.View style={[styles.disc, { transform: [{ scale }] }]}>
          <Icon name="mic" size={46} color={colors.onLime} />
        </Animated.View>

        <AppText style={styles.headline}>
          {returning ? `Welcome\nback.` : `Save your\nprogress.`}
        </AppText>
        <AppText variant="body" color={colors.textMuted} style={styles.sub}>
          {returning
            ? 'Sign back in to pick up your streak, phrasebook, and progress.'
            : 'Sign in to keep your streak, phrasebook, and progress on every device.'}
        </AppText>
      </View>

      <View style={styles.footer}>
        {appleAvailable ? (
          <View style={styles.appleWrap}>
            {busy === 'apple' ? (
              <View style={[styles.appleBtn, styles.appleBusy]}>
                <ActivityIndicator color="#FFFFFF" />
              </View>
            ) : (
              <AppleAuthentication.AppleAuthenticationButton
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={radius.pill}
                style={styles.appleBtn}
                onPress={() => runSignIn('apple', signInWithApple)}
              />
            )}
          </View>
        ) : null}

        <Pressable
          onPress={() => runSignIn('google', signInWithGoogle)}
          disabled={!!busy}
          accessibilityRole="button"
          accessibilityLabel="Continue with Google"
          accessibilityState={{ disabled: !!busy, busy: busy === 'google' }}
          style={({ pressed }) => [styles.googleBtn, pressed && styles.pressed, !!busy && styles.dim]}
        >
          {busy === 'google' ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <>
              <GoogleG />
              <AppText variant="label">Continue with Google</AppText>
            </>
          )}
        </Pressable>

        <AppText variant="caption" color={colors.textFaint} center style={styles.fine}>
          We only use this to save your progress. No posts, ever.
        </AppText>
      </View>
    </Screen>
  );
}

// A small multi-color "G" mark (Feather has no brand glyphs).
function GoogleG() {
  return (
    <View style={ggStyles.wrap}>
      <AppText style={ggStyles.g}>G</AppText>
    </View>
  );
}
const ggStyles = StyleSheet.create({
  wrap: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  g: { fontFamily: fonts.extrabold, fontSize: 19, color: '#4285F4' },
});

const makeStyles = () =>
  StyleSheet.create({
    body: { flex: 1, justifyContent: 'center' },
    disc: {
      width: 104,
      height: 104,
      borderRadius: 30,
      backgroundColor: colors.lime,
      borderWidth: 2.5,
      borderColor: colors.borderStrong,
      alignItems: 'center',
      justifyContent: 'center',
      ...stickerShadow(colors.borderStrong, 6, 6),
    },
    headline: {
      fontFamily: fonts.extrabold,
      fontSize: 39,
      lineHeight: 42,
      letterSpacing: -1.4,
      marginTop: spacing.xl,
      color: colors.text,
    },
    sub: { marginTop: spacing.md, lineHeight: 24, maxWidth: 320 },

    footer: { gap: spacing.md, paddingBottom: spacing.sm },
    appleWrap: { alignSelf: 'stretch' },
    appleBtn: { height: 56, alignSelf: 'stretch' },
    appleBusy: {
      backgroundColor: '#000000',
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
    },
    googleBtn: {
      minHeight: 56,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      alignSelf: 'stretch',
      backgroundColor: colors.surface,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      ...stickerShadow(colors.borderStrong),
    },
    pressed: { opacity: 0.85 },
    dim: { opacity: 0.5 },
    fine: { marginTop: spacing.xs },
  });
