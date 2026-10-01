import type { Language } from '../store/useAppStore';

// Display metadata for each practice language. Labels are in English (the app
// chrome stays English); `native` is the endonym, `flag` an emoji.
export interface LanguageMeta {
  label: string;
  native: string;
  flag: string;
  short: string; // compact switcher label
  speech: string; // BCP-47 tag for expo-speech TTS
}

export const LANGUAGE_META: Record<Language, LanguageMeta> = {
  en: { label: 'English', native: 'English', flag: '🇬🇧', short: 'EN', speech: 'en-US' },
  es: { label: 'Spanish', native: 'Español', flag: '🇪🇸', short: 'ES', speech: 'es-ES' },
};

/** BCP-47 voice tag for expo-speech in the given language. */
export function speechTag(language: Language): string {
  return LANGUAGE_META[language].speech;
}

// The order languages are offered/shown in.
export const LANGUAGE_ORDER: Language[] = ['en', 'es'];

// --- Accent (per-language) — drives the TTS voice + the grading norm. The id IS
// the BCP-47 tag so it can be used directly as a voice tag. ---
export interface AccentOption {
  id: string;
  label: string;
}
export const ACCENTS: Record<Language, AccentOption[]> = {
  en: [
    { id: 'en-US', label: 'American' },
    { id: 'en-GB', label: 'British' },
    { id: 'en-AU', label: 'Australian' },
  ],
  es: [
    { id: 'es-419', label: 'Latin American' },
    { id: 'es-ES', label: 'Castilian' },
  ],
};
/** The default accent for a language (matches LANGUAGE_META's voice tag). */
export const defaultAccent = (language: Language): string => LANGUAGE_META[language].speech;
/** Human label for an accent id, e.g. 'en-GB' → 'British'. */
export const accentLabel = (language: Language, id: string): string =>
  ACCENTS[language].find((a) => a.id === id)?.label ?? id;

// --- CEFR level (self-selected per language) — biases cue difficulty. ---
export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export const CEFR_LEVELS: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export const LEVEL_LABEL: Record<Level, string> = {
  A1: 'Beginner',
  A2: 'Elementary',
  B1: 'Intermediate',
  B2: 'Upper intermediate',
  C1: 'Advanced',
  C2: 'Fluent',
};
