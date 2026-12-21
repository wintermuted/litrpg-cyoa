import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileBooks, compileCampaigns } from '../src/build/compileBooks';
import { STOCK_CHARACTER } from '../src/ui/practiceBattle';
import { escapeRegExp } from './screens';

const root = fileURLToPath(new URL('../../../', import.meta.url));

/** The keys whose strings are names: titles, and the counted objects in kids' math puzzles. */
const NAME_KEYS = new Set(['name', 'title', 'objects']);

/** Collects every name and title string in compiled book or campaign data. */
function namesIn(value: unknown, names: Set<string>): Set<string> {
  if (Array.isArray(value)) value.forEach((item) => namesIn(item, names));
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      if (NAME_KEYS.has(key) && typeof child === 'string' && child.trim()) names.add(child.trim());
      else namesIn(child, names);
    }
  }
  return names;
}

/**
 * Matches text as whole English words, so `Gob` doesn't hide the start of `Goblin`. Only ASCII
 * letters and digits count as neighbors: `en-XA` pads messages with accented letters right after
 * an interpolated name, and `en-Arab` puts bidi controls around it.
 */
function wholeText(text: string): RegExp {
  return new RegExp(`(?<![A-Za-z0-9])${escapeRegExp(text)}(?![A-Za-z0-9])`);
}

const publicDir = path.join(root, 'apps/reader/public');
const { books, stockEnemies } = compileBooks(path.join(root, 'books'), publicDir);
const { campaigns } = compileCampaigns(path.join(root, 'campaigns'), books, publicDir);

/**
 * The book content the pseudo-locale pass accepts as English: names and titles of books,
 * campaigns, origins, stats, items, skills, enemies and people, and of the Battler's built-in
 * practice character, which stands in for a book's character. Content is English in every
 * language. Where it fills a whole element, the element is marked `translate="no"`, which the
 * check skips; these patterns cover the rest, where a name is interpolated into a translated
 * message or an attribute such as `aria-label`. Longer names come first, so a name is removed
 * whole before its own words are.
 */
export const BOOK_CONTENT: RegExp[] = [
  ...namesIn([books, stockEnemies, campaigns, STOCK_CHARACTER], new Set()),
]
  .sort((first, second) => second.length - first.length)
  .map(wholeText);
