// @vitest-environment jsdom

import { afterEach, expect, test } from 'vitest';
import i18n, { addressWithoutLanguage, chooseLanguage, languageStorageKey } from './config';
import { createFormatters } from './formatters';

afterEach(() => {
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});

test("detects ?lng= first, then the saved choice, then the browser's languages", () => {
  window.history.replaceState(null, '', '/?lng=fr');
  localStorage.setItem(languageStorageKey, 'de');
  const detected = i18n.services.languageDetector.detect() as string[];
  expect(detected.slice(0, 2)).toEqual(['fr', 'de']);
  expect(detected.slice(2)).toContain(navigator.language);
});

test('saves the language the player chooses', async () => {
  await chooseLanguage('en');
  expect(localStorage.getItem(languageStorageKey)).toBe('en');
  expect(i18n.resolvedLanguage).toBe('en');
});

test("doesn't save a language it only detected", async () => {
  window.history.replaceState(null, '', '/?lng=en-XA');
  await i18n.changeLanguage();
  expect(i18n.resolvedLanguage).toBe('en-XA');
  expect(localStorage.getItem(languageStorageKey)).toBeNull();
});

test('keeps a language picked after a ?lng= link when the page reloads', async () => {
  window.history.replaceState(null, '', '/?debug&lng=en-Arab#/book/trail?slot=2');
  await i18n.changeLanguage();
  expect(i18n.resolvedLanguage).toBe('en-Arab');
  await chooseLanguage('en-XA');
  expect(window.location.search + window.location.hash).toBe('?debug#/book/trail?slot=2');
  await i18n.changeLanguage();
  expect(i18n.resolvedLanguage).toBe('en-XA');
});

test('switches for this visit only when told not to save', async () => {
  await chooseLanguage('en-XA', { save: false });
  expect(i18n.resolvedLanguage).toBe('en-XA');
  expect(localStorage.getItem(languageStorageKey)).toBeNull();
});

test('takes ?lng= out of the query or the route, leaving the rest as written', () => {
  expect(addressWithoutLanguage('https://reader.test/?lng=en-XA#/')).toBe('https://reader.test/#/');
  expect(addressWithoutLanguage('https://reader.test/#/book/trail?lng=en-XA&new')).toBe(
    'https://reader.test/#/book/trail?new',
  );
  expect(addressWithoutLanguage('https://reader.test/#/kids?lng=en-Arab')).toBe(
    'https://reader.test/#/kids',
  );
  expect(addressWithoutLanguage('https://reader.test/?debug#/battler/lab')).toBe(
    'https://reader.test/?debug#/battler/lab',
  );
});

test('keeps <html lang> and dir in step with the language shown', async () => {
  await i18n.changeLanguage('en-Arab');
  expect(document.documentElement.lang).toBe('en-Arab');
  expect(document.documentElement.dir).toBe('rtl');
  await i18n.changeLanguage('en-GB');
  expect(document.documentElement.lang).toBe('en');
  expect(document.documentElement.dir).toBe('ltr');
});

test('loads both pseudo-locales outside production builds', async () => {
  await i18n.changeLanguage('en-XA');
  expect(i18n.t('app.nav.library')).toMatch(/^\[Ŀīƀřȧřẏ.*\]$/);
});

test('formats with the language it is given', () => {
  const de = createFormatters('de');
  expect(de.number(1234.5)).toBe('1.234,5');
  expect(createFormatters('en').list(['a', 'b', 'c'])).toBe('a, b, and c');
});

test('formats dates and numbers in the pseudo-locales unlike US English', () => {
  const day = new Date(Date.UTC(2026, 11, 20, 12));
  const options = { timeZone: 'UTC' } as const;
  // en-Arab groups digits with a narrow no-break space, which keeps a number together in
  // right-to-left text.
  for (const [locale, formatted] of [
    ['en-XA', '1’234.5'],
    ['en-Arab', '1\u202F234.5'],
  ]) {
    const { number, date } = createFormatters(locale);
    expect(number(1234.5)).toBe(formatted);
    expect(date(day, options)).toBe('20.12.2026');
    expect((1234.5).toLocaleString(locale)).toBe(formatted);
    expect(day.toLocaleDateString(locale, options)).toBe('20.12.2026');
  }
  const { number, date } = createFormatters('en');
  expect(number(1234.5)).toBe('1,234.5');
  expect(date(day, options)).toBe('12/20/2026');
});
