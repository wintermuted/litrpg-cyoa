import type { Plugin } from 'vite';

/**
 * Returns the site's address with a trailing slash, so page URLs resolve inside it.
 *
 * @param value - The `SITE_URL` deploy setting, such as `https://example.com/games/`. Empty or
 *   missing means the address isn't known, as in development and the test builds.
 * @returns The address, or `undefined` when the setting is empty or missing.
 * @throws `Error` if the setting isn't an absolute `http` or `https` URL, or has a query or
 *   fragment, so a mistyped setting fails the build instead of publishing a wrong address.
 */
export function siteUrl(value: string | undefined): string | undefined {
  const setting = value?.trim();
  if (!setting) return undefined;
  let url: URL;
  try {
    url = new URL(setting);
  } catch {
    throw new Error(
      `SITE_URL must be an absolute URL, such as https://example.com/games/: "${value}"`,
    );
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new Error(`SITE_URL must be an http or https URL: "${value}"`);
  if (url.search || url.hash)
    throw new Error(`SITE_URL can't have a query or fragment: "${value}"`);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

/**
 * Returns a Vite plugin that gives the reader's page the site's address as `og:url`, for link
 * previews. Every other absolute URL the site needs, such as a canonical link, an `og:image` or a
 * sitemap, should come from the same address.
 *
 * @param url - The site's address from {@link siteUrl}, or `undefined` when it isn't known, which
 *   adds nothing.
 */
export function siteUrlTag(url: string | undefined): Plugin {
  return {
    name: 'litrpg-site-url',
    transformIndexHtml() {
      if (url === undefined) return [];
      return [{ tag: 'meta', attrs: { property: 'og:url', content: url }, injectTo: 'head' }];
    },
  };
}
