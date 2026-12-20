import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// WCAG 2.2 Level AA, as the wintermuted accessibility standard requires.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['light', 'dark', 'sepia'] as const;
const SETTINGS_KEY = 'litrpg-cyoa:reading-settings';

interface Screen {
  name: string;
  path: string;
  /** Brings the screen into the state to check, after its heading shows. */
  open?: (page: Page) => Promise<void>;
}

const beginFirstOrigin = async (page: Page) => {
  await page
    .getByRole('button', { name: /^Begin as / })
    .first()
    .click();
  await expect(page.locator('main.story')).toBeVisible();
};

const openFooterPopover = (title: string) => async (page: Page) => {
  await page.getByRole('button', { name: new RegExp(`^${title}`) }).click();
  await expect(page.getByRole('dialog', { name: title })).toBeVisible();
};

// Every screen is public: the reader has no accounts.
const SCREENS: Screen[] = [
  { name: 'library', path: './#/' },
  { name: 'reading settings', path: './#/', open: openFooterPopover('Reading settings') },
  { name: 'sound settings', path: './#/', open: openFooterPopover('Sound') },
  { name: 'book origins', path: './#/book/sunken-vault?new' },
  { name: 'book story', path: './#/book/sunken-vault?new', open: beginFirstOrigin },
  {
    name: 'book saves',
    path: './#/book/sunken-vault?new',
    open: async (page) => {
      await beginFirstOrigin(page);
      await page.getByRole('button', { name: 'Saves' }).click();
      await expect(page.getByRole('dialog', { name: 'Saves' })).toBeVisible();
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
  {
    name: 'kids spelling puzzle',
    path: './#/book/lantern-library?new',
    open: async (page) => {
      await page.getByText('Help Pip gather the tiles').click();
      await expect(page.getByRole('list', { name: 'Letter tiles' })).toBeVisible();
    },
  },
  {
    name: 'kids counting puzzle',
    path: './#/book/lantern-library?new',
    open: async (page) => {
      await page.getByText('Help Pip gather the tiles').click();
      for (const letter of 'hen') {
        await page.getByRole('button', { name: `Letter ${letter}`, exact: true }).click();
      }
      await page.getByRole('button', { name: 'Check my word' }).click();
      await page.getByText('Look under the reading bench').click();
      await page.getByText('Bring the stones to the lantern').click();
      await expect(page.getByRole('group', { name: 'Number pad' })).toBeVisible();
    },
  },
  { name: 'credits', path: './art-credits.html' },
];

for (const theme of THEMES) {
  test.describe(`${theme} theme`, () => {
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme === 'dark' ? 'dark' : 'light' });
      await page.addInitScript(
        ([key, value]) => localStorage.setItem(key, value),
        [
          SETTINGS_KEY,
          JSON.stringify({
            textSize: 'standard',
            lineSpacing: 'standard',
            theme,
            motion: 'reduced',
          }),
        ],
      );
    });

    for (const screen of SCREENS) {
      test(`${screen.name} has no axe violations`, async ({ page }) => {
        await page.goto(screen.path);
        await expect(page.locator('h1').first()).toBeVisible();
        await screen.open?.(page);
        const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
        expect(
          violations.map(
            ({ id, impact, help, nodes }) =>
              `${id} (${impact}): ${help}: ${nodes.map(({ target }) => target.join(' ')).join(', ')}`,
          ),
        ).toEqual([]);
      });
    }
  });
}
