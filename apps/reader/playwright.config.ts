import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: './e2e',
  // The pseudo-locale pass has its own configuration, which serves an `e2e` mode build.
  testMatch: 'a11y.spec.ts',
  forbidOnly: !!process.env.CI,
  // In CI, the JSON report is what tools/a11y-badge.mjs reads to write the WCAG checks badge.
  reporter: process.env.CI
    ? [['list'], ['github'], ['json', { outputFile: 'a11y-report.json' }]]
    : 'list',
  use: {
    ...devices['Desktop Chrome'],
    // At a domain's root. The pseudo-locale checks serve their build under a path.
    baseURL: `http://localhost:${PORT}/`,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  },
  // Serves the production build, so run `nx run reader:build` first (`nx run reader:a11y` does).
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
});
