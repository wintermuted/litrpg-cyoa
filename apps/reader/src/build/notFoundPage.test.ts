// @vitest-environment jsdom

import type { ResolvedConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { addPseudoLocales } from '../i18n/pseudo-locale';
import { resources } from '../i18n/resources';
import { buildCatalogs } from './localizedMetadata';
import { notFoundPage, notFoundPages } from './notFoundPage';

const english = resources.en.translation.app;
const pseudo = addPseudoLocales(resources, 'en');

/** Returns the page a 404 file's HTML describes. */
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

/** Returns the built 404 page for a language. */
function pageFor(language: string, url?: string) {
  const page = notFoundPages(buildCatalogs('e2e'), url).find(
    (candidate) => candidate.language === language,
  );
  if (!page) throw new Error(`No 404 page for ${language}`);
  return { ...page, document: parse(page.html) };
}

describe('notFoundPages', () => {
  it('shows the English text, as the production build writes it at 404.html', () => {
    const pages = notFoundPages(buildCatalogs('production'), undefined);
    expect(pages.map(({ language, fileName }) => ({ language, fileName }))).toEqual([
      { language: 'en', fileName: '404.html' },
    ]);
    const page = parse(pages[0].html);
    expect(page.documentElement.lang).toBe('en');
    expect(page.documentElement.dir).toBe('ltr');
    expect(page.title).toBe(english.title.pageNotFound);
    expect(page.querySelector('h1')?.textContent).toBe(english.notFound.page);
    expect(page.querySelector('main')?.textContent).toContain(english.notFound.pageBody);
    expect(page.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
  });

  it.each(['en-XA', 'en-Arab'] as const)(
    "writes %s's page in its own folder, from that language's catalog",
    (language) => {
      const { fileName, document } = pageFor(language);
      const app = pseudo[language].translation.app as typeof english;
      expect(fileName).toBe(`${language}/404.html`);
      expect(document.documentElement.lang).toBe(language);
      expect(document.documentElement.dir).toBe(language === 'en-Arab' ? 'rtl' : 'ltr');
      expect(document.title).toBe(app.title.pageNotFound);
      expect(document.querySelector('a')?.textContent).toBe(app.notFound.backToLibrary);
      expect(document.title).not.toBe(english.title.pageNotFound);
    },
  );

  it.each([
    [undefined, '/'],
    ['https://litrpg-cyoa.jnyeholt.io/', '/'],
    ['https://wintermuted.github.io/litrpg-cyoa/', '/litrpg-cyoa/'],
  ])('starts the link and icon at the root of %s, at any depth', (url, root) => {
    const { document } = pageFor('en', url);
    expect(document.querySelector('a')?.getAttribute('href')).toBe(root);
    expect(document.querySelector('img')?.getAttribute('src')).toBe(`${root}icons/book-192.png`);
    expect(document.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(document.querySelector('link[rel="icon"]')?.getAttribute('href')).toBe(
      `${root}icons/book.svg`,
    );
  });

  it('escapes the catalog text', () => {
    const [page] = notFoundPages(
      {
        en: {
          translation: {
            app: { ...english, notFound: { ...english.notFound, page: 'Lost & <found>' } },
          },
        },
      },
      undefined,
    );
    expect(page.html).toContain('<h1>Lost &amp; &lt;found&gt;</h1>');
  });

  it('fails when a catalog has no text for one of its keys', () => {
    const { pageBody: _pageBody, ...notFound } = english.notFound;
    expect(() =>
      notFoundPages({ fr: { translation: { app: { ...english, notFound } } } }, undefined),
    ).toThrow("The 'fr' catalog has no text for 'app.notFound.pageBody', which the 404 page needs");
  });
});

describe('notFoundPage', () => {
  /** Runs the plugin's hooks for a Vite mode and returns the files it emits. */
  function emitted(mode: string, url?: string) {
    const plugin = notFoundPage(url);
    const call = (hook: unknown, context: object, ...args: unknown[]) =>
      (hook as (...hookArgs: unknown[]) => unknown).apply(context, args);
    call(plugin.configResolved, {}, { mode } as ResolvedConfig);
    const files = new Map<string, string>();
    call(plugin.generateBundle, {
      emitFile: ({ fileName, source }: { fileName: string; source: string }) =>
        files.set(fileName, source),
    });
    return files;
  }

  it('writes only the English page to production builds', () => {
    expect([...emitted('production').keys()]).toEqual(['404.html']);
  });

  it('writes a page for each pseudo-locale outside production, under the site path', () => {
    const files = emitted('e2e', 'http://localhost:4174/under/a/path/');
    expect([...files.keys()]).toEqual(['404.html', 'en-XA/404.html', 'en-Arab/404.html']);
    expect(
      parse(files.get('en-Arab/404.html') ?? '')
        .querySelector('a')
        ?.getAttribute('href'),
    ).toBe('/under/a/path/');
  });
});
