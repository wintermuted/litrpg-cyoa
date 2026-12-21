import { expect, test } from '@playwright/test';
import { BOOK_CONTENT } from './bookContent';
import { expectPseudoLocalized, type PseudoLocale } from './pseudo-locale-page';
import { catalogText, SCREENS } from './screens';

// Loads every screen in both pseudo-locales, which `e2e` mode builds generate from the English
// catalog. Each one must show only catalog text, apart from English book content, set <html lang>
// and dir, and not scroll sideways. Run with `npx nx run reader:pseudo-locale`.
const LOCALES: PseudoLocale[] = ['en-XA', 'en-Arab'];

for (const screen of SCREENS) {
  for (const locale of LOCALES) {
    test(`${screen.name} is localized and fits in ${locale}`, async ({ page }) => {
      await expectPseudoLocalized(page, screen.path, {
        locale,
        allow: [...BOOK_CONTENT, ...(screen.allow ?? [])],
        ready: async (readyPage) => {
          await readyPage.locator('h1').first().waitFor();
          await screen.open?.(readyPage, catalogText(locale));
        },
      });
    });
  }
}

// The health bar drains toward the inline start, so it scales from the inline-start edge: the
// left in en-XA and the right in en-Arab. This catches direction rules the CSS minifier drops,
// as it did when it rewrote :dir(rtl) as a :lang() list without en-Arab.
for (const [locale, edge] of [
  ['en-XA', 'left'],
  ['en-Arab', 'right'],
] as const) {
  test(`the health bar shrinks toward the ${edge} in ${locale}`, async ({ page }) => {
    await page.goto(`./?lng=${locale}#/battler/fight?stock=goblin&level=1`);
    const fill = page.locator('.health-bar-fill').first();
    await fill.waitFor();
    const { originX, width } = await fill.evaluate((element) => ({
      originX: parseFloat(getComputedStyle(element).transformOrigin),
      width: (element as HTMLElement).offsetWidth,
    }));
    expect(originX).toBeCloseTo(edge === 'left' ? 0 : width, 0);
  });
}
