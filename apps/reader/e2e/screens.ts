import { expect, type Page } from '@playwright/test';
import { createInstance, type TFunction } from 'i18next';
import en from '../src/i18n/locales/en';
import { addPseudoLocales, installPseudoFormats } from '../src/i18n/pseudo-locale';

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
  /** English content the pseudo-locale check accepts on this screen, beyond book names. */
  allow?: RegExp[];
}

// Formats values in the pseudo-locales as the page does, so looked-up text matches it.
installPseudoFormats();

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

/** Matches an accessible name that starts with the given text. */
function startsWith(text: string): RegExp {
  return new RegExp(`^${escapeRegExp(text)}`);
}

/** Starts a book as its first origin and waits for the story. */
const beginFirstOrigin = async (page: Page) => {
  // The button's name includes the origin's name, which is book content, so pick it by position.
  await page.locator('.origin-options li button').first().click();
  await expect(page.locator('main.story')).toBeVisible();
};

/** Starts Sunken Vault and goes to the chapel guard, whose passage has a check. */
const approachGuard = async (page: Page) => {
  await beginFirstOrigin(page);
  // Choices are book content, so pick "Approach the guard" by position: it's the chapel's first.
  await page.locator('.choices button.choice').first().click();
  await expect(page.locator('.choices button.check')).toBeVisible();
};

/** Rolls the chapel guard's check, then opens the journal to show the outcome in its path. */
const rollGuardCheck = async (page: Page) => {
  await approachGuard(page);
  await page.locator('.choices button.check').click();
  await expect(page.locator('.roll')).toBeVisible();
  await page.locator('details.journal > summary').click();
  await expect(page.locator('.journal-path .path-check')).toBeVisible();
};

/** Returns steps that open the footer settings popover with the given title. */
const openFooterPopover =
  (title: 'app.readingSettings.title' | 'app.sound.title') => async (page: Page, t: TFunction) => {
    // The trigger's name also includes the current setting, after the title.
    await page.getByRole('button', { name: startsWith(t(title)) }).click();
    await expect(page.getByRole('dialog', { name: t(title) })).toBeVisible();
  };

/** Returns a backup file's text, made at a fixed time, from the given app with the given data. */
const backupFile = (app: string, data: Record<string, string>) =>
  JSON.stringify({ app, schemaVersion: 1, exportedAt: '2026-12-28T10:00:00.000Z', data });

/** Returns steps that open Reading settings and pick a file to restore. */
const pickBackup = (name: string, text: string) => async (page: Page, t: TFunction) => {
  await openFooterPopover('app.readingSettings.title')(page, t);
  await page
    .locator('#reading-settings input[type="file"]')
    .setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) });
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
  {
    name: 'backup downloaded',
    path: './#/',
    open: async (page, t) => {
      await openFooterPopover('app.readingSettings.title')(page, t);
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: t('app.backup.backUp') }).click();
      await download;
      await expect(page.locator('#reading-settings [role="status"] p')).toBeVisible();
    },
  },
  {
    name: 'restore backup',
    path: './#/',
    open: async (page, t) => {
      await pickBackup(
        'litrpg-cyoa-backup-2026-12-28.json',
        backupFile('litrpg-cyoa', {
          'litrpg-cyoa:sunken-vault:1': '{}',
          'litrpg-cyoa:campaign:tidewardens:auto': '{}',
          'litrpg-cyoa-delve:v1': '{}',
          'litrpg-cyoa-battler-records:v1': '{}',
          'litrpg-cyoa:audio-settings': '{}',
        }),
      )(page, t);
      await expect(
        page.getByRole('group', { name: t('app.backup.confirm.heading') }),
      ).toBeVisible();
    },
  },
  {
    // The file and app names would move in en-Arab if they weren't isolated.
    name: 'refused backup',
    path: './#/',
    open: async (page, t) => {
      await pickBackup('#4 notes backup!.json', backupFile('sub-killer', {}))(page, t);
      await expect(page.locator('#reading-settings [role="alert"]')).toBeVisible();
    },
  },
  { name: 'sound settings', path: './#/', open: openFooterPopover('app.sound.title') },
  { name: 'book origins', path: './#/book/sunken-vault?new' },
  { name: 'book story', path: './#/book/sunken-vault?new', open: beginFirstOrigin },
  {
    name: 'book equipped gear',
    path: './#/book/sunken-vault?new',
    open: async (page, t) => {
      await beginFirstOrigin(page);
      // Every run starts with a torch to equip. An equipped card is tinted, so check its text.
      await page
        .locator('.item-card .item-action', { hasText: t('character.inventory.equip') })
        .first()
        .click();
      await expect(page.locator('.item-card.equipped .item-description')).toBeVisible();
    },
  },
  { name: 'book check', path: './#/book/sunken-vault?new', open: approachGuard },
  { name: 'book check result', path: './#/book/sunken-vault?new', open: rollGuardCheck },
  {
    name: 'book saves',
    path: './#/book/sunken-vault?new',
    open: async (page, t) => {
      await beginFirstOrigin(page);
      // The button's name starts with an icon.
      await page.getByRole('button', { name: t('reader.toolbar.saves') }).click();
      await expect(page.getByRole('dialog', { name: t('reader.saves.heading') })).toBeVisible();
    },
  },
  { name: 'book not found', path: './#/book/missing' },
  // The slot is empty in a new browser, so the reader shows a notice above the origin choice.
  { name: 'missing save slot', path: './#/book/sunken-vault?slot=2' },
  { name: 'campaign', path: './#/campaign/tidewardens' },
  { name: 'campaign adventure', path: './#/campaign/tidewardens/play' },
  { name: 'battler', path: './#/battler' },
  { name: 'battler fight', path: './#/battler/fight?stock=goblin&level=1' },
  {
    name: 'battler fight log',
    // A fixed seed, so the first attack never ends the fight and hides the log toggle.
    path: './#/battler/fight?stock=goblin&level=1&seed=1',
    open: async (page, t) => {
      await page.getByRole('button', { name: startsWith(t('combat.commands.attack')) }).click();
      // The toggle's name ends with the number of log entries, which grows as the fight goes on.
      const [logPrefix] = t('combat.log.toggle', { count: 2, number: '#' }).split('#');
      await page.getByRole('button', { name: startsWith(logPrefix) }).click();
      await expect(page.locator('#combat-log-panel')).toBeVisible();
    },
  },
  { name: 'delve', path: './#/delve' },
  { name: 'daily delve', path: './#/delve/daily' },
  { name: 'balance lab', path: './?debug#/battler/lab' },
  { name: 'enemy editor', path: './?debug#/battler/editor' },
  { name: 'kids library', path: './#/kids' },
  { name: 'kids book', path: './#/book/lantern-library?new' },
  {
    name: 'kids spelling puzzle',
    path: './#/book/lantern-library?new',
    open: startSpelling,
  },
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
