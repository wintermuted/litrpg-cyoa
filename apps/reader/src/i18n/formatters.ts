import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from './config';

/** Locale-aware formatters for the language the reader shows. */
export interface Formatters {
  /** The BCP 47 tag the formatters use, such as `en` or `en-XA`. */
  locale: string;
  /** Formats a number, such as `1,234`. */
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** Formats a fraction from 0 to 1 as a percentage, such as `25%`. */
  percent: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** Formats a number with its sign, such as `+2` or `−1`. */
  signed: (value: number) => string;
  /** Formats a date, by default as a medium date such as `Dec 21, 2026`. */
  date: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
  /** Formats a date and time, by default as a medium date and short time. */
  dateTime: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
  /** Joins items into a list, such as `a, b and c`. */
  list: (items: readonly string[], options?: Intl.ListFormatOptions) => string;
}

/**
 * Returns formatters for a language. Outside React, pass `i18n.resolvedLanguage`; in a
 * component, use {@link useFormatters} so the text updates when the language changes.
 *
 * @param locale - The BCP 47 tag to format for.
 */
export function createFormatters(locale: string): Formatters {
  return {
    locale,
    number: (value, options) => new Intl.NumberFormat(locale, options).format(value),
    percent: (value, options) =>
      new Intl.NumberFormat(locale, { style: 'percent', ...options }).format(value),
    signed: (value) => new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' }).format(value),
    date: (value, options = { dateStyle: 'medium' }) =>
      new Intl.DateTimeFormat(locale, options).format(value),
    dateTime: (value, options = { dateStyle: 'medium', timeStyle: 'short' }) =>
      new Intl.DateTimeFormat(locale, options).format(value),
    list: (items, options = { type: 'conjunction' }) =>
      new Intl.ListFormat(locale, options).format(items),
  };
}

/** Returns formatters for the language i18next shows now, outside React. */
export function currentFormatters(): Formatters {
  return createFormatters(i18n.resolvedLanguage ?? i18n.language);
}

/**
 * Returns a language's name in that language, capitalized as a menu item, such as `English` or
 * `Français`, so a reader finds their language whatever the page is in. Returns the tag itself
 * if the browser has no name for it.
 *
 * @param language - The BCP 47 tag, such as `en` or `en-XA`.
 */
export function languageName(language: string): string {
  const [first = '', ...rest] =
    new Intl.DisplayNames(language, { type: 'language' }).of(language) ?? language;
  return first.toLocaleUpperCase(language) + rest.join('');
}

/** Returns formatters for the language the reader shows, updating when it changes. */
export function useFormatters(): Formatters {
  const { i18n: instance } = useTranslation();
  const locale = instance.resolvedLanguage ?? instance.language;
  return useMemo(() => createFormatters(locale), [locale]);
}
