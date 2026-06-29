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
