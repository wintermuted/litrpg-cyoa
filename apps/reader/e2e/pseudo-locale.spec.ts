import { expect, test } from '@playwright/test';
import { BOOK_CONTENT } from './bookContent';
import { expectPseudoLocalized, type PseudoLocale } from './pseudo-locale-page';
import { catalogText, SCREENS } from './screens';

// Loads every screen in both pseudo-locales, which `e2e` mode builds generate from the English
// catalog. Each one must show only catalog text, apart from English book content, set <html lang>
// and dir, and keep English book content left to right. The page check also fails a page or a
// container holding the main content that scrolls sideways or cuts content off, and, in en-Arab, a
// value drawn in a different order from how it reads isolated. Run with
// `npx nx run reader:pseudo-locale`.
const LOCALES: PseudoLocale[] = ['en-XA', 'en-Arab'];

// On a phone, each number pad key is a quarter of the pad, which fits a digit but not a word.
// Every key's label, including Backspace's and Clear's in a longer language, must fit inside it.
test.describe('the number pad on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  const counting = SCREENS.find(({ name }) => name === 'kids counting puzzle')!;

  for (const locale of ['en', ...LOCALES] as const) {
    test(`every key's label fits inside it in ${locale}`, async ({ page }) => {
      await page.goto(`./?lng=${locale}#/book/lantern-library?new`);
      await page.locator('h1').first().waitFor();
      await counting.open!(page, catalogText(locale));
      const spills = await page.locator('.number-pad button').evaluateAll((buttons) =>
        buttons.flatMap((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          const text = range.getBoundingClientRect();
          const box = button.getBoundingClientRect();
          return text.left < box.left || text.right > box.right ? [button.textContent] : [];
        }),
      );
      expect(spills).toEqual([]);
    });
  }
});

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
      // English book text keeps its own direction, so in en-Arab its punctuation stays at the end.
      const rightToLeft = await page
        .locator('[lang="en"]')
        .evaluateAll((marked) =>
          marked
            .filter((element) => getComputedStyle(element).direction !== 'ltr')
            .map((element) => element.outerHTML.slice(0, 120)),
        );
      expect(rightToLeft).toEqual([]);
    });
  }
}

for (const locale of LOCALES) {
  test(`the app switcher loads the live list and works by keyboard in ${locale}`, async ({
    page,
  }) => {
    await page.route('https://jnyeholt.io/apps.json', (route) =>
      route.fulfill({
        json: [{ id: 'example', name: 'Example App', url: 'https://example.jnyeholt.io/' }],
      }),
    );
    await page.goto(`./?lng=${locale}#/`);
    const button = page.getByRole('button', { name: catalogText(locale)('app.footer.apps') });
    await button.focus();
    await page.keyboard.press('Enter');
    const link = page.getByRole('link', { name: 'Example App' });
    await expect(link).toHaveAttribute('href', 'https://example.jnyeholt.io/');
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(link).toBeHidden();
    await expect(button).toBeFocused();
  });
}

// The spelling puzzle's slots spell an English word, so they read h, e, n from left to right in
// every language.
for (const locale of ['en', ...LOCALES] as const) {
  test(`the spelled word reads left to right in ${locale}`, async ({ page }) => {
    const t = catalogText(locale);
    const spelling = SCREENS.find(({ name }) => name === 'kids spelling puzzle')!;
    await page.goto(`./?lng=${locale}#/book/lantern-library?new`);
    await page.locator('h1').first().waitFor();
    await spelling.open!(page, t);
    for (const letter of 'hen') {
      await page
        .getByRole('button', { name: t('reader.spell.letter', { letter }), exact: true })
        .click();
    }
    const slots = await page.locator('.spell-slots li').evaluateAll((items) =>
      items.map((item) => ({
        letter: item.textContent,
        left: item.getBoundingClientRect().left,
      })),
    );
    const word = slots
      .sort((a, b) => a.left - b.left)
      .map(({ letter }) => letter)
      .join('');
    expect(word).toBe('hen');
  });
}

// The e2e build has three languages, so Reading settings has a language picker. A pick is saved and
// takes `?lng=` out of the address, so reloading the page keeps it, even after a `?lng=` link.
test('a language picked in Reading settings survives a reload', async ({ page }) => {
  const readingSettings = SCREENS.find(({ name }) => name === 'reading settings')!;
  await page.goto('./?lng=en-Arab#/');
  await page.locator('h1').first().waitFor();
  await readingSettings.open!(page, catalogText('en-Arab'));
  const picker = page.getByLabel(catalogText('en-Arab')('app.readingSettings.language'));
  // en-Arab sets each word in marks that draw it right to left, so its name doesn't start with Ḗ.
  await expect(picker.locator('option')).toHaveText(['English', /^Ḗƞɠŀīşħ/, /Ḗƞɠŀīşħ/]);
  await picker.selectOption('en-XA');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  expect(new URL(page.url()).search).toBe('');

  await page.reload();
  const t = catalogText('en-XA');
  await expect(page.getByRole('link', { name: t('app.nav.library') })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en-XA');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
  await readingSettings.open!(page, t);
  await expect(page.getByLabel(t('app.readingSettings.language'))).toHaveValue('en-XA');
});

// The build these checks serve is the old address's last release, so every page above also shows
// the notice that the app has moved. Backing up from the notice reports the file in its own
// message, which must be localized, with the file name isolated, too.
for (const locale of LOCALES) {
  test(`the moved notice links to the new address and backs up in ${locale}`, async ({ page }) => {
    const t = catalogText(locale);
    await expectPseudoLocalized(page, './#/', {
      locale,
      allow: BOOK_CONTENT,
      ready: async (readyPage) => {
        await readyPage.locator('h1').first().waitFor();
        const download = readyPage.waitForEvent('download');
        await readyPage.getByRole('button', { name: t('app.moved.backUp'), exact: true }).click();
        await download;
        await expect(readyPage.locator('.moved-notice [role="status"] p')).toBeVisible();
      },
    });
    await expect(page.getByRole('link', { name: 'litrpg-cyoa.jnyeholt.io' })).toHaveAttribute(
      'href',
      'https://litrpg-cyoa.jnyeholt.io/',
    );
  });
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

// The build writes the server's 404 page in each language, at `<language>/404.html`, from that
// language's catalog. The server shows it at a missing page's own address, at any depth, so its
// icon and link start at the site's path, which this build serves under.
for (const locale of LOCALES) {
  test(`the 404 page is localized and links to the library in ${locale}`, async ({ page }) => {
    const t = catalogText(locale);
    await expectPseudoLocalized(page, `./${locale}/404.html`, { locale });
    await expect(page.locator('h1')).toHaveText(t('app.notFound.page'));
    await expect(page).toHaveTitle(t('app.title.pageNotFound'));
    await expect
      .poll(() => page.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
    await page.getByRole('link', { name: t('app.notFound.backToLibrary') }).click();
    await expect(page).toHaveURL(test.info().project.use.baseURL!);
    await expect(page.locator('h1').first()).toBeVisible();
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

// On a phone the balance lab's table scrolls inside its own frame. If anything in it escapes the
// frame, the page grows wider than the screen, and in right to left opens scrolled away from its
// content.
test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });

  for (const locale of ['en', ...LOCALES] as const) {
    test(`the balance lab keeps to the screen's width in ${locale}`, async ({ page }) => {
      await page.goto(`./?debug&lng=${locale}#/battler/lab`);
      await page.locator('.balance-grid table').first().waitFor();
      const { scrollWidth, scrollX } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        scrollX: window.scrollX,
      }));
      expect(scrollWidth).toBe(360);
      expect(scrollX).toBe(0);
    });
  }

  // The story map in author playtest mode is wider than a phone. It scrolls inside its own frame,
  // so the passage and the playtest tools still fit the screen. The reader scrolls in
  // `.app-content`, not the document, so that's where sideways scrolling would show.
  const story = SCREENS.find(({ name }) => name === 'book story')!;

  for (const locale of ['en', ...LOCALES] as const) {
    test(`the story keeps to the screen's width with the story map open in ${locale}`, async ({
      page,
    }) => {
      const t = catalogText(locale);
      await page.goto(`./?debug&lng=${locale}#/book/sunken-vault?new`);
      await page.locator('h1').first().waitFor();
      await story.open!(page, t);
      await page
        .locator('summary')
        .filter({ hasText: t('reader.storyMap.summary') })
        .click();
      await page.locator('.story-map svg').waitFor();
      const overflow = await page.evaluate(() => {
        const sideways = (element: Element) => element.scrollWidth - element.clientWidth;
        return {
          content: sideways(document.querySelector('.app-content')!),
          page: sideways(document.documentElement),
          mapScrolls: sideways(document.querySelector('.story-map-scroll')!) > 0,
        };
      });
      expect(overflow).toEqual({ content: 0, page: 0, mapScrolls: true });
    });
  }
});
