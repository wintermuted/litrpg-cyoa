import fs from 'node:fs';
import path from 'node:path';
// Vite 5 bundles relative imports in its config but externalizes bare package imports.
import { compileBook } from '../../../../packages/engine/src/compile';
import type { BookDef } from '@litrpg-cyoa/engine';

export interface CompileBooksResult {
  books: BookDef[];
  errors: string[];
  warnings: string[];
  /** Every source file read, so the dev server can watch them. */
  files: string[];
}

/** Compiles every `books/<slug>/` folder that has a `book.yaml`. */
export function compileBooks(dir: string): CompileBooksResult {
  const result: CompileBooksResult = { books: [], errors: [], warnings: [], files: [] };
  if (!fs.existsSync(dir)) {
    result.warnings.push(`No books directory at ${dir}`);
    return result;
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
    );
    result.errors.push(...out.errors);
    result.warnings.push(...out.warnings);
    if (out.book) result.books.push(out.book);
  }
  result.books.sort((a, b) => a.title.localeCompare(b.title));
  return result;
}
