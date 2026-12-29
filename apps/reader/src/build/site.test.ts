import type { HtmlTagDescriptor, IndexHtmlTransformContext, Plugin, UserConfig } from 'vite';
import type { VitePWAOptions } from 'vite-plugin-pwa';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { movedSettings, navigateFallbackAllowlist, siteUrl } from './site';

// Records the options vite.config.ts gives the PWA plugin, which the plugin doesn't expose.
const pwa = vi.hoisted(() => ({ options: [] as Partial<VitePWAOptions>[] }));
vi.mock('vite-plugin-pwa', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vite-plugin-pwa')>();
  return {
    ...actual,
    VitePWA: (options: Partial<VitePWAOptions>) => {
      pwa.options.push(options);
      return actual.VitePWA(options);
    },
  };
});

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Returns vite.config.ts as it loads with the given `SITE_URL` setting, or with none. */
async function loadConfig(setting: string | undefined): Promise<UserConfig> {
  vi.stubEnv('SITE_URL', setting);
  vi.resetModules();
  return (await import('../../vite.config')).default as UserConfig;
}

/** Returns the plugins in Vite's `plugins` option, which can nest them in arrays. */
function flattenPlugins(option: unknown): Plugin[] {
  if (Array.isArray(option)) return option.flatMap(flattenPlugins);
  return option ? [option as Plugin] : [];
}

/** Returns the `og:url` the config's plugins give the reader's page, or `undefined` if none. */
async function ogUrl(config: UserConfig): Promise<string | undefined> {
  const tags: HtmlTagDescriptor[] = [];
  for (const plugin of flattenPlugins(config.plugins)) {
    if (plugin.name !== 'litrpg-site-url') continue;
    const hook = plugin.transformIndexHtml;
    const handler = (typeof hook === 'function' ? hook : hook?.handler) as (
      html: string,
      context: IndexHtmlTransformContext,
    ) => Promise<HtmlTagDescriptor[]> | HtmlTagDescriptor[];
    tags.push(...(await handler('', { path: '/index.html' } as IndexHtmlTransformContext)));
  }
  const tag = tags.find(({ attrs }) => attrs?.property === 'og:url');
  return tag?.attrs?.content as string | undefined;
}

describe('siteUrl', () => {
  it.each([undefined, '', '  '])('treats %j as an unknown address', (setting) => {
    expect(siteUrl(setting)).toBeUndefined();
  });

  it.each([
    ['https://example.com', 'https://example.com/'],
    ['https://example.com/games', 'https://example.com/games/'],
    [' http://localhost:4173/under/a/path/ ', 'http://localhost:4173/under/a/path/'],
  ])('reads %j as %j, ending in a slash', (setting, address) => {
    expect(siteUrl(setting)).toBe(address);
  });

  it.each([
    ['example.com/games', 'must be an absolute URL'],
    ['/games/', 'must be an absolute URL'],
    ['ftp://example.com/', 'must be an http or https URL'],
    ['https://example.com/?from=ci', "can't have a query or fragment"],
    ['https://example.com/#/', "can't have a query or fragment"],
  ])('fails the build on %j', (setting, problem) => {
    expect(() => siteUrl(setting)).toThrow(problem);
  });
});

describe('movedSettings', () => {
  it.each([
    [undefined, undefined],
    ['', ' '],
  ])('turns the notice off when neither is set: %j, %j', (to, stopDate) => {
    expect(movedSettings(to, stopDate)).toBeUndefined();
  });

  it('reads the new address, ending in a slash, and the stop date', () => {
    expect(movedSettings(' https://litrpg-cyoa.jnyeholt.io ', '2027-03-29 ')).toEqual({
      to: 'https://litrpg-cyoa.jnyeholt.io/',
      stopDate: '2027-03-29',
    });
  });

  it.each([
    ['https://litrpg-cyoa.jnyeholt.io/', undefined, 'must be set together'],
    [undefined, '2027-03-29', 'must be set together'],
    ['litrpg-cyoa.jnyeholt.io', '2027-03-29', 'must be an absolute URL'],
    ['http://litrpg-cyoa.jnyeholt.io/', '2027-03-29', 'must be an https URL'],
    ['https://litrpg-cyoa.jnyeholt.io/?from=pages', '2027-03-29', "can't have a query"],
    ['https://litrpg-cyoa.jnyeholt.io/', '29/03/2027', 'must be a date'],
    ['https://litrpg-cyoa.jnyeholt.io/', '2027-02-30', 'must be a date'],
  ])('fails the build on %j and %j', (to, stopDate, problem) => {
    expect(() => movedSettings(to, stopDate)).toThrow(problem);
  });
});

describe('the build', () => {
  it.each([
    ['no address', undefined, undefined],
    ['a domain root', 'https://example.com', 'https://example.com/'],
    ['a path', 'https://example.com/under/a/path', 'https://example.com/under/a/path/'],
  ])('works at %s, with relative URLs and the address as og:url', async (_where, setting, url) => {
    const config = await loadConfig(setting);
    expect(config.base).toBe('./');
    expect(await ogUrl(config)).toBe(url);
  });

  it('fails when SITE_URL is mistyped', async () => {
    await expect(loadConfig('example.com')).rejects.toThrow('SITE_URL must be an absolute URL');
  });

  it('gives the reader the moved notice only when the MOVED settings are set', async () => {
    expect((await loadConfig(undefined)).define).toEqual({ __MOVED__: 'null' });
    vi.stubEnv('MOVED_TO', 'https://litrpg-cyoa.jnyeholt.io/');
    vi.stubEnv('MOVED_STOP_DATE', '2027-03-29');
    expect(JSON.parse((await loadConfig(undefined)).define!.__MOVED__)).toEqual({
      to: 'https://litrpg-cyoa.jnyeholt.io/',
      stopDate: '2027-03-29',
    });
  });
});

/**
 * Returns whether the service worker answers a navigation with its cached `index.html`, as
 * Workbox's navigation route decides: by testing the allowlist against the path and query, not the
 * hash.
 */
function fallsBack(allowlist: RegExp[], address: string): boolean {
  const { pathname, search } = new URL(address);
  return allowlist.some((pattern) => pattern.test(pathname + search));
}

/** The reader's page, as players and its own links open it, relative to the site's root. */
const READER_PAGES = [
  '',
  'index.html',
  '?debug',
  '?lng=en-XA',
  '#/book/sunken-vault?new',
  '?debug&lng=en-Arab#/battler/lab',
  'index.html?debug#/book/sunken-vault',
];

/** Missing pages, relative to the site's root, which the server answers with its 404 page. */
const MISSING_PAGES = ['no-such-page', 'a/b/missing', 'a/', 'a/index.html', 'no-such-page?x=/'];

describe('the service worker', () => {
  /** Returns the navigation fallback allowlist the build gives Workbox with a `SITE_URL`. */
  async function allowlist(setting: string | undefined): Promise<RegExp[]> {
    pwa.options.length = 0;
    await loadConfig(setting);
    expect(pwa.options).toHaveLength(1);
    return pwa.options[0].workbox?.navigateFallbackAllowlist ?? [];
  }

  it.each([
    ['https://wintermuted.github.io/litrpg-cyoa', 'https://wintermuted.github.io/litrpg-cyoa/'],
    ['https://litrpg-cyoa.jnyeholt.io/', 'https://litrpg-cyoa.jnyeholt.io/'],
  ])(
    'with SITE_URL %s, opens only the reader offline and leaves missing pages to the server',
    async (setting, root) => {
      const patterns = await allowlist(setting);
      for (const page of READER_PAGES) expect(fallsBack(patterns, root + page), page).toBe(true);
      for (const page of MISSING_PAGES) expect(fallsBack(patterns, root + page), page).toBe(false);
    },
  );

  it('under a path, leaves the rest of the domain to the server', async () => {
    const patterns = await allowlist('https://wintermuted.github.io/litrpg-cyoa/');
    for (const address of ['/', '/?debug', '/other/', '/litrpg-cyoa/litrpg-cyoa/'])
      expect(fallsBack(patterns, `https://wintermuted.github.io${address}`), address).toBe(false);
  });

  it("without SITE_URL, opens the reader at any folder's root", async () => {
    const patterns = await allowlist(undefined);
    for (const root of ['https://example.com/', 'http://localhost:4174/under/a/path/']) {
      for (const page of READER_PAGES) expect(fallsBack(patterns, root + page), page).toBe(true);
      for (const page of ['no-such-page', 'a/b/missing', 'no-such-page?x=/'])
        expect(fallsBack(patterns, root + page), page).toBe(false);
    }
  });

  it('matches the characters of the site path literally', () => {
    const patterns = navigateFallbackAllowlist('https://example.com/a.b+c/');
    expect(fallsBack(patterns, 'https://example.com/a.b+c/?debug')).toBe(true);
    expect(fallsBack(patterns, 'https://example.com/aXbbc/')).toBe(false);
  });
});
