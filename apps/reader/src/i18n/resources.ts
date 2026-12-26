import en from './locales/en';

/** The language the reader is written in. Text missing from another catalog falls back to it. */
export const sourceLanguage = 'en';

/**
 * The catalogs for every language the reader ships, keyed by BCP 47 language tag. To add a
 * language, add its catalog here; the language picker in Reading settings then lists it. Stories
 * in `books/` stay English, even read aloud, in every language. The build reads this too, to give
 * each language its own page metadata and web manifest, so this module mustn't depend on the
 * browser or the Vite environment.
 */
export const resources = {
  en: { translation: en },
};

/** A language the reader ships a catalog for. */
export type SupportedLanguage = keyof typeof resources;
