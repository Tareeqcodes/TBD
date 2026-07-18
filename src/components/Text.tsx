import React from 'react';
import { Text as RNText, StyleProp, TextStyle } from 'react-native';
import { colors, fonts, typography } from '../theme';

type Variant = keyof typeof typography;

interface AppTextProps {
  children: React.ReactNode;
  variant?: Variant;
  color?: string;
  center?: boolean;
  /** Render in JetBrains Mono — for numbers/measurements (streak, XP, reflex…). */
  mono?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

/** Typed text helper so screens stay consistent with the type scale. */
export function AppText({
  children,
  variant = 'body',
  color = colors.text,
  center,
  mono,
  style,
  numberOfLines,
}: AppTextProps) {
  return (
    <RNText
      numberOfLines={numberOfLines}
      style={[
        typography[variant],
        { color },
        center && { textAlign: 'center' },
        mono && { fontFamily: fonts.mono },
        style,
      ]}
    >
      {children}
    </RNText>
  );
}
