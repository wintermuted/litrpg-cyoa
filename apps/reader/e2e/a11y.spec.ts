import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { catalogText, escapeRegExp, SCREENS } from './screens';

// WCAG 2.2 Level AA, as the wintermuted accessibility standard requires.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const THEMES = ['light', 'dark', 'sepia'] as const;
const SETTINGS_KEY = 'litrpg-cyoa:reading-settings';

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
        await screen.open?.(page, catalogText('en'));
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

// WCAG 2.4.3 Focus Order and 2.1.2 No Keyboard Trap: a modal takes focus, keeps it, and gives it
// back to the control that opened it.
test('the saves dialog keeps keyboard focus while it is open', async ({ page }) => {
  const t = catalogText('en');
  await page.goto('./#/book/sunken-vault?new');
  await page.locator('.origin-options li button').first().click();
  await expect(page.locator('main.story')).toBeVisible();
  // The button's name starts with an icon.
  const opener = page.getByRole('button', { name: t('reader.toolbar.saves') });
  const dialog = page.getByRole('dialog', { name: t('reader.saves.heading') });
  const close = dialog.getByRole('button', { name: t('reader.saves.close') });
  const focusInDialog = () =>
    dialog.evaluate((element) => element.contains(document.activeElement));

  await opener.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(close).toBeFocused();

  // Tab goes through every control and wraps from the last back to the first.
  const controls = await dialog.locator('button:enabled').count();
  expect(controls).toBeGreaterThan(2);
  for (let press = 1; press < controls; press++) {
    await page.keyboard.press('Tab');
    expect(await focusInDialog()).toBe(true);
    await expect(close).not.toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  // Shift+Tab wraps from the first control to the last.
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: t('reader.saves.importFile') })).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();

  // Closing with the Close button returns focus too.
  await page.keyboard.press('Enter');
  await expect(close).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

// WCAG 2.4.3 Focus Order and 2.4.11 Focus Not Obscured: the combat log covers part of the page, so
// it follows its toggle in the Tab order and closes when focus moves anywhere else.
test('the combat log closes when keyboard focus leaves it', async ({ page }) => {
  const t = catalogText('en');
  // The author tools jump straight to the vault's fight, so no roll decides whether it happens.
  await page.goto('./?debug#/book/sunken-vault?new');
  await page.locator('.origin-options li button').first().click();
  await page.getByLabel(t('battler.playtest.passage'), { exact: true }).selectOption('vault');
  await page.getByRole('button', { name: t('battler.playtest.jump') }).click();
  // The toggle's name ends with the number of log entries.
  const [logPrefix] = t('combat.log.toggle', { count: 2, number: '#' }).split('#');
  const toggle = page.getByRole('button', { name: new RegExp(`^${escapeRegExp(logPrefix)}`) });
  const log = page.getByRole('dialog', { name: t('combat.log.title') });
  const close = log.getByRole('button', { name: t('combat.log.close') });

  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(close).toBeFocused();

  // Shift+Tab from the panel's first control goes back to the toggle and keeps the panel open.
  await page.keyboard.press('Shift+Tab');
  await expect(toggle).toBeFocused();
  await expect(log).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();

  // Tab past the panel's last stop moves on to what follows the toggle, and the panel closes.
  const stops = await log.locator('button, [tabindex="0"]').count();
  for (let press = 0; press < stops; press++) await page.keyboard.press('Tab');
  await expect(log).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(
    await toggle.evaluate((element) => {
      const focused = document.activeElement;
      return (
        !!focused &&
        focused !== document.body &&
        !!(element.compareDocumentPosition(focused) & Node.DOCUMENT_POSITION_FOLLOWING)
      );
    }),
  ).toBe(true);
});
