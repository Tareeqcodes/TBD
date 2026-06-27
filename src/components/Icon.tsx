import React from 'react';
import Feather from '@expo/vector-icons/Feather';
import { colors } from '../theme';

export type IconName = keyof typeof Feather.glyphMap;

interface IconProps {
  name: IconName;
  size?: number;
  color?: string;
}

/** Clean line icon (Feather). Replaces emoji for app chrome. */
export function Icon({ name, size = 20, color = colors.text }: IconProps) {
  return <Feather name={name} size={size} color={color} />;
}
