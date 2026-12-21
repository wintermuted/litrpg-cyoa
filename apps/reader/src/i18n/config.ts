import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import en from './locales/en';
import { addPseudoLocales } from './pseudo-locale';

/** The language the reader is written in. Text missing from another catalog falls back to it. */
export const sourceLanguage = 'en';

/**
 * The catalogs for every language the reader ships, keyed by BCP 47 language tag. To add a
 * language, add its catalog here. Stories in `books/` and read-aloud stay English in every
 * language.
 */
export const resources = {
  en: { translation: en },
};

/** A language the reader ships a catalog for. */
export type SupportedLanguage = keyof typeof resources;

/**
 * The catalogs i18next loads. Development, test and `--mode e2e` builds also get the `en-XA` and
 * `en-Arab` pseudo-locales, generated from English; production builds leave them out.
 */
const loadedResources =
  import.meta.env.MODE === 'production' ? resources : addPseudoLocales(resources, sourceLanguage);

/** The localStorage key that holds the language the reader picked. */
export const languageStorageKey = 'litrpg-cyoa:language';

/**
 * Sets `<html lang>` and `dir` to the language the reader shows, so assistive technology,
 * hyphenation, fonts and right-to-left layout follow it. Does nothing outside a browser.
 */
export function syncDocumentLanguage(): void {
  if (typeof document === 'undefined') return;
  const language = i18n.resolvedLanguage ?? i18n.language;
  document.documentElement.lang = language;
  document.documentElement.dir = i18n.dir(language);
}

i18n.on('languageChanged', syncDocumentLanguage);

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: loadedResources,
    supportedLngs: Object.keys(loadedResources),
    fallbackLng: sourceLanguage,
    // React already escapes the text it renders.
    interpolation: { escapeValue: false },
    detection: {
      order: ['querystring', 'localStorage', 'navigator'],
      lookupQuerystring: 'lng',
      lookupLocalStorage: languageStorageKey,
      // Only chooseLanguage saves a language, so a ?lng= link or the browser's language is never
      // saved over the reader's own pick.
      caches: [],
    },
    initAsync: false,
  });

/**
 * Switches the reader to a language the player picked and saves it, so later visits use it ahead
 * of the browser's language. A `?lng=` link still takes priority. If storage is unavailable, the
 * choice lasts only until the page reloads.
 *
 * @param language - The language the player picked.
 */
export async function chooseLanguage(language: SupportedLanguage): Promise<void> {
  try {
    localStorage.setItem(languageStorageKey, language);
  } catch {
    // Storage can be off or full. The language still changes for this visit.
  }
  await i18n.changeLanguage(language);
}

/** The reader's i18next instance, initialized with every catalog in `resources`. */
export default i18n;
