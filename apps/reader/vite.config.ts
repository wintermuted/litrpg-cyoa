import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { booksPlugin } from './src/build/booksPlugin';

export default defineConfig({
  // Relative base so the site works from any GitHub Pages sub-path.
  base: './',
  plugins: [react(), booksPlugin('../../books')],
  build: {
    outDir: '../../dist/apps/reader',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
  },
});
