import { defineConfig, devices } from '@playwright/test';

const PORT = 4174;
// The accessibility checks serve their build at a domain's root, and these checks serve theirs
// under a path, so CI checks that the reader works at both. It isn't a path the site deploys to.
const BASE_PATH = '/under/a/path/';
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
    baseURL: `http://localhost:${PORT}${BASE_PATH}`,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  webServer: {
    command: `npx vite build --mode e2e --outDir ${OUT_DIR} --emptyOutDir && npx vite preview --outDir ${OUT_DIR} --base ${BASE_PATH} --port ${PORT} --strictPort`,
    // The 404 pages' links start at the site's path, which only SITE_URL gives. The MOVED settings
    // turn on the notice that only the old address's last release shows, so every page is also
    // checked with it, including its address and date in en-Arab.
    env: {
      SITE_URL: `http://localhost:${PORT}${BASE_PATH}`,
      MOVED_TO: 'https://litrpg-cyoa.jnyeholt.io/',
      MOVED_STOP_DATE: '2027-03-29',
    },
    url: `http://localhost:${PORT}${BASE_PATH}`,
    reuseExistingServer: !process.env.CI,
    timeout: 240_000,
  },
});
