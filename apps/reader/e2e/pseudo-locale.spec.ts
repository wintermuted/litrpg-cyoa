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

// The build writes English metadata into index.html and a manifest for each pseudo-locale; the
// reader swaps them for the language it shows. Each must be that language's catalog text.
for (const locale of LOCALES) {
  test(`the page metadata and installed-app manifest are in ${locale}`, async ({ page }) => {
    const t = catalogText(locale);
    const english = catalogText('en');
    await page.goto(`./?lng=${locale}`);
    await page.locator('h1').first().waitFor();
    const content = (selector: string) =>
      page.locator(`head meta[${selector}]`).getAttribute('content');
    expect(await content('name="description"')).toBe(t('app.description'));
    expect(await content('property="og:site_name"')).toBe(t('app.name'));
    expect(await content('property="og:title"')).toBe(t('app.title.library'));
    expect(await content('name="twitter:description"')).toBe(t('app.description'));
    expect(t('app.description')).not.toBe(english('app.description'));
    const href = await page.locator('head link[rel="manifest"]').getAttribute('href');
    const response = await page.request.get(new URL(href!, page.url()).href);
    expect(response.ok()).toBe(true);
    expect(await response.json()).toMatchObject({
      name: t('app.name'),
      short_name: t('app.shortName'),
      description: t('app.description'),
      lang: locale,
      dir: locale === 'en-Arab' ? 'rtl' : 'ltr',
    });
  });
}

// The health bar drains toward the inline start, so its fill is anchored at the inline-start
// edge: the left in en-XA and the right in en-Arab. The test halves the fill, then checks which
// edge of the bar it still touches.
for (const [locale, edge] of [
  ['en-XA', 'left'],
  ['en-Arab', 'right'],
] as const) {
  test(`the health bar shrinks toward the ${edge} in ${locale}`, async ({ page }) => {
    await page.goto(`./?lng=${locale}#/battler/fight?stock=goblin&level=1`);
    const fill = page.locator('.health-bar-fill').first();
    await fill.waitFor();
    const { bar, half } = await fill.evaluate((element) => {
      const span = element as HTMLElement;
      span.style.transition = 'none';
      span.style.inlineSize = '50%';
      return {
        bar: span.parentElement!.getBoundingClientRect().toJSON(),
        half: span.getBoundingClientRect().toJSON(),
      };
    });
    expect(half.width).toBeCloseTo(bar.width / 2 - 1, 0);
    expect(half[edge]).toBeCloseTo(bar[edge] + (edge === 'left' ? 1 : -1), 0);
  });
}
