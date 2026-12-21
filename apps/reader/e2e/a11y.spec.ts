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
