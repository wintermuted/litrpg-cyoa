import path from 'node:path';
import type { Plugin } from 'vite';
import { compileBooks } from './compileBooks';

const VIRTUAL_ID = 'virtual:books';
const RESOLVED_ID = '\0' + VIRTUAL_ID;

/**
 * Exposes every compiled book as `import books from 'virtual:books'`.
 * Validation errors fail `vite build` and show in the dev server overlay.
 */
export function booksPlugin(dir = 'books'): Plugin {
  let root = process.cwd();
  return {
    name: 'litrpg-books',
    configResolved(config) {
      root = config.root;
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      const result = compileBooks(path.resolve(root, dir));
      result.files.forEach((f) => this.addWatchFile(f));
      result.warnings.forEach((w) => this.warn(w));
      if (result.errors.length)
        this.error(`Book validation failed:\n  ${result.errors.join('\n  ')}`);
      return `export default ${JSON.stringify(result.books)};`;
    },
    configureServer(server) {
      const booksDir = path.resolve(root, dir);
      server.watcher.add(booksDir);
      const reload = (file: string) => {
        if (!path.resolve(file).startsWith(booksDir)) return;
        const mod = server.moduleGraph.getModuleById(RESOLVED_ID);
        if (mod) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      };
      server.watcher.on('change', reload);
      server.watcher.on('add', reload);
      server.watcher.on('unlink', reload);
    },
  };
}
