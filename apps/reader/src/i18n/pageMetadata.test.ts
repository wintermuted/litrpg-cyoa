// @vitest-environment jsdom

import { afterAll, beforeEach, expect, test } from 'vitest';
import i18n from './config';
import { manifestFileName, pageMetadata, showPageMetadata } from './pageMetadata';
import { addPseudoLocales } from './pseudo-locale';
import { resources } from './resources';

const pseudo = addPseudoLocales(resources, 'en');

beforeEach(() => {
  document.head.innerHTML = `
    <meta name="description" content="English description" />
    <meta property="og:site_name" content="English name" />
    <meta property="og:title" content="English title" />
    <meta property="og:description" content="English description" />
    <meta name="twitter:title" content="English title" />
    <meta name="twitter:description" content="English description" />
    <link rel="manifest" href="./manifest.webmanifest" />`;
});

afterAll(() => i18n.changeLanguage('en'));

const meta = (selector: string) =>
  document.head.querySelector(`meta[${selector}]`)?.getAttribute('content');
const manifestHref = () =>
  document.head.querySelector('link[rel="manifest"]')?.getAttribute('href');

test('shows the metadata and switches the manifest, then switches back to the source one', () => {
  const metadata = { title: 'T', description: 'D', name: 'N', shortName: 'S' };
  showPageMetadata(document, metadata, manifestFileName('en-XA'));
  expect([meta('name="description"'), meta('property="og:site_name"')]).toEqual(['D', 'N']);
  expect([meta('property="og:title"'), meta('name="twitter:title"')]).toEqual(['T', 'T']);
  expect(manifestHref()).toBe('./manifest.en-XA.webmanifest');
  showPageMetadata(document, metadata, manifestFileName('en-Arab'));
  expect(manifestHref()).toBe('./manifest.en-Arab.webmanifest');
  showPageMetadata(document, metadata, undefined);
  expect(manifestHref()).toBe('./manifest.webmanifest');
});

test('leaves a page without a manifest link alone', () => {
  document.head.querySelector('link')?.remove();
  showPageMetadata(
    document,
    pageMetadata(() => 'text'),
    manifestFileName('en-XA'),
  );
  expect(document.head.querySelector('link')).toBeNull();
});

test('keeps the page metadata and manifest in the language the reader shows', async () => {
  await i18n.changeLanguage('en-Arab');
  const app = pseudo['en-Arab'].translation.app as typeof resources.en.translation.app;
  expect(meta('name="description"')).toBe(app.description);
  expect(meta('property="og:site_name"')).toBe(app.name);
  expect(meta('name="twitter:title"')).toBe(app.title.library);
  expect(manifestHref()).toBe('./manifest.en-Arab.webmanifest');
  await i18n.changeLanguage('en-GB');
  expect(meta('name="description"')).toBe(resources.en.translation.app.description);
  expect(manifestHref()).toBe('./manifest.webmanifest');
});
