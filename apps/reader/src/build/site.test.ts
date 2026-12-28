import type { HtmlTagDescriptor, IndexHtmlTransformContext, Plugin, UserConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { siteUrl } from './site';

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
});
