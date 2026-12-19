import fs from 'node:fs';
import path from 'node:path';
// Vite 5 bundles relative imports in its config but externalizes bare package imports.
import { compileBestiary, compileBook } from '../../../../packages/engine/src/compile';
import { compileCampaign } from '../../../../packages/engine/src/campaign';
import type { BookDef, CampaignDef, StockEnemy } from '@litrpg-cyoa/engine';
import { MUSIC } from '../audio/catalog';

/**
 * Reports cover artwork that names a bitmap missing from `public/covers/`.
 *
 * @param source - The file the cover came from, used to label the error.
 * @param publicDir - The reader's public folder. When empty, every named artwork is reported.
 * @returns One error message when the artwork is missing, otherwise an empty array.
 */
function missingArtwork(
  { artwork }: BookDef['cover'],
  source: string,
  publicDir: string,
): string[] {
  if (!artwork) return [];
  const file = `${artwork}.webp`;
  if (
    publicDir &&
    fs.statSync(path.join(publicDir, 'covers', file), { throwIfNoEntry: false })?.isFile()
  )
    return [];
  return [`${source}: 'cover.artwork' names missing bitmap '${file}'`];
}

/** Reports book audio settings that name tracks missing from the catalog. */
export function unknownTracks(book: BookDef): string[] {
  const audio = book.audio;
  if (!audio) return [];
  const named: [string, string | null | undefined][] = [
    ['audio.music', audio.music],
    ['audio.combat', audio.combat],
    ...Object.entries(audio.passages ?? {}).map(([id, track]): [string, string | null] => [
      `audio.passages.${id}`,
      track,
    ]),
  ];
  return named
    .filter(([, track]) => track && !Object.hasOwn(MUSIC, track))
    .map(
      ([label, track]) =>
        `${book.slug}/book.yaml: '${label}' names unknown track '${track}' (available: ${Object.keys(MUSIC).join(', ')})`,
    );
}

/** The output of {@link compileBooks}. */
export interface CompileBooksResult {
  /** The books that compiled without errors, sorted by title. */
  books: BookDef[];
  /** The shared enemies from `books/bestiary.yaml`, or empty when there is none. */
  stockEnemies: StockEnemy[];
  /** Problems that should fail the build, each prefixed with the file it came from. */
  errors: string[];
  /** Problems worth reporting that don't fail the build. */
  warnings: string[];
  /** Every source file read, so the dev server can watch them. */
  files: string[];
}

/**
 * Compiles every `books/<slug>/` folder that has a `book.yaml`, after the shared
 * `bestiary.yaml`. Also checks audio track names and cover artwork.
 *
 * @param dir - The books folder.
 * @param publicDir - The reader's public folder, where cover bitmaps live.
 */
export function compileBooks(dir: string, publicDir: string): CompileBooksResult {
  const result: CompileBooksResult = {
    books: [],
    stockEnemies: [],
    errors: [],
    warnings: [],
    files: [],
  };
  if (!fs.existsSync(dir)) {
    result.warnings.push(`No books directory at ${dir}`);
    return result;
  }
  const bestiaryPath = path.join(dir, 'bestiary.yaml');
  if (fs.existsSync(bestiaryPath)) {
    result.files.push(bestiaryPath);
    const bestiary = compileBestiary(fs.readFileSync(bestiaryPath, 'utf8'));
    result.stockEnemies = bestiary.stockEnemies;
    result.errors.push(...bestiary.errors.map((error) => `books/bestiary.yaml: ${error}`));
  }
  const folders = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const slug of folders) {
    const bookDir = path.join(dir, slug);
    const yamlPath = path.join(bookDir, 'book.yaml');
    if (!fs.existsSync(yamlPath)) {
      result.warnings.push(`${slug}: no book.yaml, skipped`);
      continue;
    }
    const mdFiles = fs
      .readdirSync(bookDir)
      .filter((f) => f.endsWith('.md'))
      .sort();
    result.files.push(yamlPath, ...mdFiles.map((f) => path.join(bookDir, f)));
    const out = compileBook(
      slug,
      fs.readFileSync(yamlPath, 'utf8'),
      mdFiles.map((file) => ({ file, text: fs.readFileSync(path.join(bookDir, file), 'utf8') })),
      result.stockEnemies,
    );
    result.errors.push(...out.errors);
    result.warnings.push(...out.warnings);
    if (out.book) {
      const errors = [
        ...unknownTracks(out.book),
        ...missingArtwork(out.book.cover, `${slug}/book.yaml`, publicDir),
      ];
      result.errors.push(...errors);
      if (!errors.length) result.books.push(out.book);
    }
  }
  result.books.sort((a, b) => a.title.localeCompare(b.title));
  return result;
}

/** The output of {@link compileCampaigns}. */
export interface CompileCampaignsResult {
  /** The campaigns that compiled without errors, sorted by title. */
  campaigns: CampaignDef[];
  /** Problems that should fail the build, each prefixed with the file it came from. */
  errors: string[];
  /** Problems worth reporting that don't fail the build. */
  warnings: string[];
  /** Every source file read, so the dev server can watch them. */
  files: string[];
}

/**
 * Compiles every `campaigns/<slug>/campaign.yaml` against the compiled books.
 *
 * @param dir - The campaigns folder. A missing folder gives an empty result.
 * @param books - The compiled books that campaigns can include.
 * @param publicDir - The reader's public folder, where cover bitmaps live.
 */
export function compileCampaigns(
  dir: string,
  books: BookDef[],
  publicDir: string,
): CompileCampaignsResult {
  const result: CompileCampaignsResult = { campaigns: [], errors: [], warnings: [], files: [] };
  if (!fs.existsSync(dir)) return result;
  const folders = fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  for (const slug of folders) {
    const yamlPath = path.join(dir, slug, 'campaign.yaml');
    if (!fs.existsSync(yamlPath)) {
      result.warnings.push(`campaigns/${slug}: no campaign.yaml, skipped`);
      continue;
    }
    result.files.push(yamlPath);
    const out = compileCampaign(slug, fs.readFileSync(yamlPath, 'utf8'), books);
    result.errors.push(...out.errors);
    result.warnings.push(...out.warnings);
    if (out.campaign) {
      const errors = missingArtwork(
        out.campaign.cover,
        `campaigns/${slug}/campaign.yaml`,
        publicDir,
      );
      result.errors.push(...errors);
      if (!errors.length) result.campaigns.push(out.campaign);
    }
  }
  result.campaigns.sort((a, b) => a.title.localeCompare(b.title));
  return result;
}
