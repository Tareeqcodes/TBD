import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, stickerShadow, useThemedStyles } from '../theme';
import { AppText } from './Text';

type ShowToast = (message: string) => void;

const ToastContext = createContext<ShowToast>(() => {});

/** Transient bottom message. Replaces blocking native Alerts for lightweight feedback. */
export function useToast(): ShowToast {
  return useContext(ToastContext);
}

const VISIBLE_MS = 2600;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback<ShowToast>(
    (msg) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(msg);
      Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      timer.current = setTimeout(() => {
        Animated.timing(anim, { toValue: 0, duration: 200, useNativeDriver: true }).start(
          ({ finished }) => finished && setMessage(null)
        );
      }, VISIBLE_MS);
    },
    [anim]
  );

  return (
    <ToastContext.Provider value={show}>
      {children}
      {message != null ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.wrap,
            { bottom: insets.bottom + spacing.xl },
            {
              opacity: anim,
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
            },
          ]}
        >
          <View style={styles.toast}>
            <AppText variant="label" color={colors.onAccent} center>
              {message}
            </AppText>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: {
      position: 'absolute',
      left: spacing.lg,
      right: spacing.lg,
      alignItems: 'center',
    },
    toast: {
      maxWidth: 420,
      backgroundColor: colors.text,
      borderRadius: radius.pill,
      borderWidth: 2,
      borderColor: colors.borderStrong,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm + 2,
      ...stickerShadow(colors.borderStrong),
    },
  });
