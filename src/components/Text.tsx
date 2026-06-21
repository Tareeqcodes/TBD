import React from 'react';
import { Text as RNText, StyleProp, TextStyle } from 'react-native';
import { colors, typography } from '../theme';

type Variant = keyof typeof typography;

interface AppTextProps {
  children: React.ReactNode;
  variant?: Variant;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}

/** Typed text helper so screens stay consistent with the type scale. */
export function AppText({
  children,
  variant = 'body',
  color = colors.text,
  center,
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
        style,
      ]}
    >
      {children}
    </RNText>
  );
}
