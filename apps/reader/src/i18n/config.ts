import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import { resources, sourceLanguage, type SupportedLanguage } from './resources';
import { manifestFileName, pageMetadata, showPageMetadata } from './pageMetadata';
import { addPseudoLocales, installPseudoFormats, type PseudoLocale } from './pseudo-locale';

export { resources, sourceLanguage, type SupportedLanguage } from './resources';

/** A language this build can show: one the reader ships, or a pseudo-locale outside production. */
export type ReaderLanguage = SupportedLanguage | PseudoLocale;

/** Whether this build includes the pseudo-locales: development, test and `--mode e2e` builds. */
const pseudoLocales = import.meta.env.MODE !== 'production';

// The pseudo-locales format dates and numbers unlike US English, such as `20.12.2026`, and
// `1’234.5` in `en-XA` or `1 234.5` in `en-Arab`, so a value hard-coded to `en-US` stands out.
// Installed before anything formats.
if (pseudoLocales) installPseudoFormats();

/**
 * The catalogs i18next loads. Development, test and `--mode e2e` builds also get the `en-XA` and
 * `en-Arab` pseudo-locales, generated from English; production builds leave them out.
 */
const loadedResources = pseudoLocales ? addPseudoLocales(resources, sourceLanguage) : resources;

/**
 * The languages this build can show, English first: the languages the reader ships, and outside
 * production builds the two pseudo-locales. The language picker lists them.
 */
export const availableLanguages = Object.keys(loadedResources) as ReaderLanguage[];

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

/**
 * Shows the page's description, link-preview text and installed-app manifest in the language the
 * reader shows, so a browser that installs the app or shares the page uses that language. Does
 * nothing outside a browser.
 */
export function syncPageMetadata(): void {
  if (typeof document === 'undefined') return;
  const language = i18n.resolvedLanguage ?? i18n.language;
  showPageMetadata(
    document,
    pageMetadata((key) => i18n.t(key, { lng: language })),
    language === sourceLanguage ? undefined : manifestFileName(language),
  );
}

i18n.on('languageChanged', syncPageMetadata);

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
 * Returns a query string without its `lng` parameter, leaving the other parameters as written.
 *
 * @param query - The query, without its leading `?`.
 */
function withoutLanguage(query: string): string {
  return query
    .split('&')
    .filter((parameter) => parameter.split('=')[0] !== 'lng')
    .join('&');
}

/**
 * Returns an address without the `?lng=` parameter the language detector reads, whether it's in
 * the query or, as the detector also accepts, in the `#/` route's query. Everything else in the
 * address stays as written.
 *
 * @param href - The full address, such as `https://example.com/?lng=en-XA#/book/x`.
 */
export function addressWithoutLanguage(href: string): string {
  const url = new URL(href);
  url.search = withoutLanguage(url.search.slice(1));
  const query = url.hash.indexOf('?');
  if (query >= 0) {
    const route = url.hash.slice(0, query);
    const rest = withoutLanguage(url.hash.slice(query + 1));
    url.hash = rest ? `${route}?${rest}` : route;
  }
  return url.href;
}

/**
 * Switches the reader to a language the player picked and, unless told not to, saves it, so later
 * visits use it ahead of the browser's language. It also takes `?lng=` out of the address, so
 * reloading the page keeps the pick; a `?lng=` link opened later still takes priority. If storage
 * is unavailable, the choice lasts only until the page reloads.
 *
 * @param language - The language the player picked.
 * @param options - Set `save` to false to switch for this visit only, as Kids' Adventures does,
 *   since it stores nothing but the skill level and story progress. Defaults to saving.
 */
export async function chooseLanguage(
  language: ReaderLanguage,
  { save = true }: { save?: boolean } = {},
): Promise<void> {
  if (save) {
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch {
      // Storage can be off or full. The language still changes for this visit.
    }
  }
  if (typeof window !== 'undefined') {
    const address = addressWithoutLanguage(window.location.href);
    if (address !== window.location.href) {
      window.history.replaceState(window.history.state, '', address);
    }
  }
  await i18n.changeLanguage(language);
}

/** The reader's i18next instance, initialized with every catalog in `resources`. */
export default i18n;
