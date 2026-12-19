import { CATALOG_DIFFICULTIES, CATALOG_LENGTHS, type CatalogMetadata } from './types';

/**
 * Validates a front-matter `catalog` mapping and returns the browse metadata.
 *
 * @param value - The raw `catalog` value. `undefined` when the field is missing.
 * @param error - Called with a message for each problem; invalid fields are left out.
 * @returns The valid fields, or `undefined` if the value is missing or isn't a mapping.
 */
export function compileCatalog(
  value: unknown,
  error: (message: string) => void,
): CatalogMetadata | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    error("'catalog' must be a mapping");
    return undefined;
  }

  const catalog: CatalogMetadata = {};
  for (const [key, entry] of Object.entries(value)) {
    switch (key) {
      case 'genres': {
        const isGenre = (tag: unknown): tag is string =>
          typeof tag === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tag);
        if (!Array.isArray(entry) || !entry.every(isGenre)) {
          error("'catalog.genres' must be a list of lowercase tags separated by hyphens");
        } else if (new Set(entry).size !== entry.length) {
          error("'catalog.genres' must not contain duplicate tags");
        } else {
          catalog.genres = entry;
        }
        break;
      }
      case 'length': {
        const length = CATALOG_LENGTHS.find((option) => option === entry);
        if (length) catalog.length = length;
        else error(`'catalog.length' must be one of: ${CATALOG_LENGTHS.join(', ')}`);
        break;
      }
      case 'difficulty': {
        const difficulty = CATALOG_DIFFICULTIES.find((option) => option === entry);
        if (difficulty) catalog.difficulty = difficulty;
        else error(`'catalog.difficulty' must be one of: ${CATALOG_DIFFICULTIES.join(', ')}`);
        break;
      }
      default:
        error(`Unknown catalog field '${key}'`);
    }
  }
  return catalog;
}
