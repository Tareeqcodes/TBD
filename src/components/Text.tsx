import React from 'react';
import { PixelRatio, Text as RNText, StyleProp, TextStyle } from 'react-native';
import { colors, fonts, typography } from '../theme';

type Variant = keyof typeof typography;

// Cap how far system text scaling can grow the app's type. Users who bump their
// OS font size get larger, readable text (accessibility), but capped so the
// tight Studio layouts (pills, cards, tab bar) don't break. Line-heights scale
// by the same factor so nothing clips.
const MAX_FONT_SCALE = 1.3;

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
  const base = typography[variant];
  // RN scales fontSize by the system setting (capped by maxFontSizeMultiplier);
  // scale the fixed lineHeight by the same clamped factor so it stays in
  // proportion and large text never clips.
  const scale = Math.min(PixelRatio.getFontScale(), MAX_FONT_SCALE);
  const scaledLineHeight =
    'lineHeight' in base && typeof base.lineHeight === 'number'
      ? Math.round(base.lineHeight * scale)
      : undefined;

  return (
    <RNText
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      style={[
        base,
        scaledLineHeight != null && { lineHeight: scaledLineHeight },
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
