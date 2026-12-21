import { expect, type Page } from '@playwright/test';
import { createInstance, type TFunction } from 'i18next';
import en from '../src/i18n/locales/en';
import { addPseudoLocales } from '../src/i18n/pseudo-locale';

/** The languages the page checks run in: English, and the two pseudo-locales. */
export type ScreenLanguage = 'en' | 'en-XA' | 'en-Arab';

/** A public screen of the reader, and how to reach the state to check. */
export interface Screen {
  /** The name the test reports. */
  name: string;
  /** The route, relative to the base URL. */
  path: string;
  /**
   * Brings the screen into the state to check, after its heading shows. Finds controls by the
   * text the given language shows, so the same steps work in English and the pseudo-locales.
   */
  open?: (page: Page, t: TFunction) => Promise<void>;
}

/** An i18next instance with the reader's catalogs, used only to look up the text a page shows. */
const instance = createInstance();
void instance.init({
  resources: addPseudoLocales({ en: { translation: en } }),
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
  initAsync: false,
});

/**
 * Returns the reader's translation function for a language, from the same catalog and
 * pseudo-locale generator the app uses, so tests find controls by the text the page shows.
 *
 * @param language - The language the page shows.
 */
export function catalogText(language: ScreenLanguage): TFunction {
  return instance.getFixedT(language);
}

/** Escapes text for use as a literal inside a regular expression. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Starts a book as its first origin and waits for the story. */
const beginFirstOrigin = async (page: Page) => {
  // The button's name includes the origin's name, which is book content, so pick it by position.
  await page.locator('.origin-options li button').first().click();
  await expect(page.locator('main.story')).toBeVisible();
};

/** Returns steps that open the footer settings popover with the given title. */
const openFooterPopover =
  (title: 'app.readingSettings.title' | 'app.sound.title') => async (page: Page, t: TFunction) => {
    // The trigger's name also includes the current setting, after the title.
    const name = new RegExp(`^${escapeRegExp(t(title))}`);
    await page.getByRole('button', { name }).click();
    await expect(page.getByRole('dialog', { name: t(title) })).toBeVisible();
  };

/** Opens the kids' book's spelling puzzle. */
const startSpelling = async (page: Page, t: TFunction) => {
  // Story choices are English in every language.
  await page.getByText('Help Pip gather the tiles').click();
  await expect(page.getByRole('list', { name: t('reader.spell.tiles') })).toBeVisible();
};

/** Every screen of the reader. The reader has no accounts, so every screen is public. */
export const SCREENS: Screen[] = [
  { name: 'library', path: './#/' },
  { name: 'reading settings', path: './#/', open: openFooterPopover('app.readingSettings.title') },
  { name: 'sound settings', path: './#/', open: openFooterPopover('app.sound.title') },
  { name: 'book origins', path: './#/book/sunken-vault?new' },
  { name: 'book story', path: './#/book/sunken-vault?new', open: beginFirstOrigin },
  {
    name: 'book saves',
    path: './#/book/sunken-vault?new',
    open: async (page, t) => {
      await beginFirstOrigin(page);
      await page.getByRole('button', { name: t('reader.toolbar.saves'), exact: true }).click();
      await expect(page.getByRole('dialog', { name: t('reader.saves.heading') })).toBeVisible();
    },
  },
  { name: 'book not found', path: './#/book/missing' },
  { name: 'campaign', path: './#/campaign/tidewardens' },
  { name: 'campaign adventure', path: './#/campaign/tidewardens/play' },
  { name: 'battler', path: './#/battler' },
  { name: 'battler fight', path: './#/battler/fight?stock=goblin&level=1' },
  { name: 'delve', path: './#/delve' },
  { name: 'daily delve', path: './#/delve/daily' },
  { name: 'balance lab', path: './?debug#/battler/lab' },
  { name: 'enemy editor', path: './?debug#/battler/editor' },
  { name: 'kids library', path: './#/kids' },
  { name: 'kids book', path: './#/book/lantern-library?new' },
  { name: 'kids spelling puzzle', path: './#/book/lantern-library?new', open: startSpelling },
  {
    name: 'kids counting puzzle',
    path: './#/book/lantern-library?new',
    open: async (page, t) => {
      await startSpelling(page, t);
      for (const letter of 'hen') {
        await page
          .getByRole('button', { name: t('reader.spell.letter', { letter }), exact: true })
          .click();
      }
      await page.getByRole('button', { name: t('reader.spell.check') }).click();
      await page.getByText('Look under the reading bench').click();
      await page.getByText('Bring the stones to the lantern').click();
      await expect(page.getByRole('group', { name: t('reader.count.numberPad') })).toBeVisible();
    },
  },
  { name: 'credits', path: './#/credits' },
];
