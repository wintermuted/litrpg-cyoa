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

/** Where the app has moved, for the notice that only the old address's last release shows. */
export interface MovedSettings {
  /** The new address, with a trailing slash, such as `https://litrpg-cyoa.jnyeholt.io/`. */
  to: string;
  /** The day the old address stops serving the app, as `YYYY-MM-DD`, such as `2027-03-29`. */
  stopDate: string;
}

/**
 * Returns where the app has moved, from the `MOVED_TO` and `MOVED_STOP_DATE` build settings. Only
 * the release built for the old address sets them, so only it shows the notice (corpo's hosting
 * runbook, step 4).
 *
 * @param to - `MOVED_TO`, the new address, such as `https://litrpg-cyoa.jnyeholt.io/`.
 * @param stopDate - `MOVED_STOP_DATE`, the day the old address stops serving the app, such as
 *   `2027-03-29`.
 * @returns The settings, or `undefined` when neither is set, as in every other build.
 * @throws `Error` if only one is set, the address isn't an absolute `https` URL without a query or
 *   fragment, or the date isn't a real `YYYY-MM-DD` date, so a mistyped setting fails the build
 *   instead of publishing a wrong notice.
 */
export function movedSettings(
  to: string | undefined,
  stopDate: string | undefined,
): MovedSettings | undefined {
  const address = to?.trim();
  const date = stopDate?.trim();
  if (!address && !date) return undefined;
  if (!address || !date)
    throw new Error('MOVED_TO and MOVED_STOP_DATE must be set together, or not at all.');
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new Error(`MOVED_TO must be an absolute URL, such as https://example.com/: "${to}"`);
  }
  if (url.protocol !== 'https:') throw new Error(`MOVED_TO must be an https URL: "${to}"`);
  if (url.search || url.hash) throw new Error(`MOVED_TO can't have a query or fragment: "${to}"`);
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : undefined;
  if (!day || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date)
    throw new Error(`MOVED_STOP_DATE must be a date such as 2027-03-29: "${stopDate}"`);
  return { to: url.href, stopDate: date };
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

/**
 * Returns the patterns of the addresses the service worker answers with its cached `index.html`
 * when they aren't precached: the reader's own page at the site's root, with or without
 * `index.html` and with any query, such as `?debug` or `?lng=en-XA`. Workbox tests each pattern
 * against a navigation's path and query, without the hash, which holds the reader's routes. Every
 * other address goes to the server, which answers a missing page with its 404 page, instead of
 * showing the library or, a folder deeper, a blank page whose relative URLs don't resolve.
 *
 * @param url - The site's address from {@link siteUrl}, or `undefined` when it isn't known. Then
 *   the root of any folder matches, since the build can be served under any path.
 */
export function navigateFallbackAllowlist(url: string | undefined): RegExp[] {
  const root =
    url === undefined ? '[^?]*/' : new URL(url).pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return [new RegExp(`^${root}(?:index\\.html)?(?:\\?.*)?$`)];
}
