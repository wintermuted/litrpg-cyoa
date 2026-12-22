import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { catalogText, SCREENS } from './screens';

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
