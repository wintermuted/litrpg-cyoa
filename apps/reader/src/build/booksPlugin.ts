import path from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { compileBooks, compileCampaigns } from './compileBooks';

const VIRTUAL_BOOKS = 'virtual:books';
const VIRTUAL_CAMPAIGNS = 'virtual:campaigns';
const VIRTUAL_BESTIARY = 'virtual:bestiary';
const RESOLVED = new Map([
  [VIRTUAL_BOOKS, '\0' + VIRTUAL_BOOKS],
  [VIRTUAL_CAMPAIGNS, '\0' + VIRTUAL_CAMPAIGNS],
  [VIRTUAL_BESTIARY, '\0' + VIRTUAL_BESTIARY],
]);

/**
 * Returns a Vite plugin that exposes every compiled book as `import books from 'virtual:books'`,
 * every campaign as `import campaigns from 'virtual:campaigns'` and the shared stock enemies as
 * `import bestiary from 'virtual:bestiary'`.
 * Validation errors fail `vite build` and show in the dev server overlay. The dev server
 * reloads the page when a source file changes.
 *
 * @param dir - The books folder, relative to the Vite root. Defaults to `books`.
 * @param campaignsDir - The campaigns folder, relative to the Vite root. Defaults to the
 *   `campaigns` folder next to `dir`.
 */
export function booksPlugin(
  dir = 'books',
  campaignsDir = path.join(dir, '..', 'campaigns'),
): Plugin {
  let config: ResolvedConfig;
  return {
    name: 'litrpg-books',
    configResolved(resolved) {
      config = resolved;
    },
    resolveId(id) {
      return RESOLVED.get(id) ?? null;
    },
    load(id) {
      if (!id.startsWith('\0') || RESOLVED.get(id.slice(1)) !== id) return null;
      const result = compileBooks(path.resolve(config.root, dir), config.publicDir);
      result.files.forEach((f) => this.addWatchFile(f));
      if (id === RESOLVED.get(VIRTUAL_BOOKS)) {
        result.warnings.forEach((w) => this.warn(w));
        if (result.errors.length)
          this.error(`Book validation failed:\n  ${result.errors.join('\n  ')}`);
        return `export default ${JSON.stringify(result.books)};`;
      }
      if (id === RESOLVED.get(VIRTUAL_BESTIARY)) {
        return `export default ${JSON.stringify(result.stockEnemies)};`;
      }
      // Campaigns are checked against the books, so book errors surface from virtual:books.
      const campaigns = compileCampaigns(
        path.resolve(config.root, campaignsDir),
        result.books,
        config.publicDir,
      );
      campaigns.files.forEach((f) => this.addWatchFile(f));
      campaigns.warnings.forEach((w) => this.warn(w));
      if (campaigns.errors.length)
        this.error(`Campaign validation failed:\n  ${campaigns.errors.join('\n  ')}`);
      return `export default ${JSON.stringify(campaigns.campaigns)};`;
    },
    configureServer(server) {
      const watched = [path.resolve(config.root, dir), path.resolve(config.root, campaignsDir)];
      watched.forEach((folder) => server.watcher.add(folder));
      const reload = (file: string) => {
        if (!watched.some((folder) => path.resolve(file).startsWith(folder))) return;
        for (const resolved of RESOLVED.values()) {
          const mod = server.moduleGraph.getModuleById(resolved);
          if (mod) server.moduleGraph.invalidateModule(mod);
        }
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', reload);
      server.watcher.on('add', reload);
      server.watcher.on('unlink', reload);
    },
  };
}
