import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
// Production builds leave out the pseudo-locales, so the pages are served from an `e2e` mode build.
// It goes under node_modules so it never replaces the production build in dist/.
const OUT_DIR = '../../node_modules/.cache/pseudo-locale/reader';

export default defineConfig({
  testDir: './e2e',
  testMatch: 'pseudo-locale.spec.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    // The trailing slash keeps the base path when a test opens a relative route.
    baseURL: `http://localhost:${PORT}/`,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npx vite build --mode e2e --outDir ${OUT_DIR} --emptyOutDir && npx vite preview --outDir ${OUT_DIR} --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
