import type { Page } from '@playwright/test';

/** A value that a right-to-left message reorders. */
export interface ReorderedValue {
  /** The value as written. */
  value: string;
  /** The value's characters in the order they're drawn, left to right, a line at a time. */
  drawn: string;
  /** The text the value is in, without the pseudo-locale's marks. */
  text: string;
}

/**
 * Returns the values on the page that aren't drawn in the order they're written. Every value here
 * is English, a code or a number, so on its own it reads left to right. In `en-Arab`, a value the
 * app doesn't isolate moves as it would in Arabic, such as `#C084FC` drawn as `C084FC#`.
 *
 * It looks at the visible text a catalog message interpolates, which the pseudo-locales mark with
 * U+E007B before each value and U+E007D after it, and compares where each character is drawn. A
 * value that wraps is compared a line at a time. A value holding translated text, which has
 * right-to-left words of its own, is skipped; the values inside it are compared.
 *
 * @param page - A Playwright page showing a pseudo-locale.
 * @returns The reordered values. Empty when every value reads as written.
 */
export function findReorderedValues(page: Page): Promise<ReorderedValue[]> {
  return page.evaluate(() => {
    const value = /\u{E007B}([^\u{E007B}\u{E007D}]*)\u{E007D}/gu;
    // Formatting characters that aren't drawn: marks, overrides, isolates and spaces.
    const invisible = /[\s\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u{E007B}\u{E007D}]/u;
    const unmarked = (text: string) =>
      text.replace(/[\u{E007B}\u{E007D}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu, '');
    const reordered: ReorderedValue[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node as Text;
      for (const match of text.data.matchAll(value)) {
        const written = match[1] ?? '';
        if (/[\u202E\u061C]/.test(written)) continue;
        const start = (match.index ?? 0) + '\u{E007B}'.length;
        // Each drawn character, in written order, grouped into the lines it's drawn on.
        const lines: { char: string; x: number }[][] = [];
        let bottom = -Infinity;
        for (let at = 0; at < written.length;) {
          const char = String.fromCodePoint(written.codePointAt(at)!);
          if (!invisible.test(char)) {
            const range = document.createRange();
            range.setStart(text, start + at);
            range.setEnd(text, start + at + char.length);
            const rect = [...range.getClientRects()].find((box) => box.width > 0 && box.height > 0);
            if (rect) {
              const middle = rect.top + rect.height / 2;
              if (middle > bottom) lines.push([]);
              bottom = Math.max(bottom, rect.bottom);
              lines.at(-1)!.push({ char, x: rect.left + rect.width / 2 });
            }
          }
          at += char.length;
        }
        const inOrder = lines.map((line) => line.map(({ char }) => char).join('')).join('|');
        const drawn = lines
          .map((line) =>
            [...line]
              .sort((a, b) => a.x - b.x)
              .map(({ char }) => char)
              .join(''),
          )
          .join('|');
        if (drawn !== inOrder) {
          reordered.push({
            value: unmarked(written),
            drawn,
            text: unmarked(text.data).replace(/\s+/g, ' ').trim().slice(0, 80),
          });
        }
      }
    }
    return reordered;
  });
}
