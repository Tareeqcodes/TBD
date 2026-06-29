import type { Language } from '../store/useAppStore';

// Display metadata for each practice language. Labels are in English (the app
// chrome stays English); `native` is the endonym, `flag` an emoji.
export interface LanguageMeta {
  label: string;
  native: string;
  flag: string;
  short: string; // compact switcher label
}

export const LANGUAGE_META: Record<Language, LanguageMeta> = {
  en: { label: 'English', native: 'English', flag: '🇬🇧', short: 'EN' },
  es: { label: 'Spanish', native: 'Español', flag: '🇪🇸', short: 'ES' },
};

// The order languages are offered/shown in.
export const LANGUAGE_ORDER: Language[] = ['en', 'es'];
