// CI runs its browser jobs in the Playwright image that matches the lockfile, which already has the
// browsers and their system libraries, so no job installs them through apt. Run this file inside
// the image to confirm it before a job starts a browser.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');

/** Returns the Playwright version that `package-lock.json` installs. */
export function lockedPlaywrightVersion(lockfile = join(root, 'package-lock.json')) {
  return JSON.parse(readFileSync(lockfile, 'utf8')).packages['node_modules/playwright'].version;
}

/** Returns the Playwright image for a Playwright version, by default the lockfile's. */
export function playwrightImage(version = lockedPlaywrightVersion()) {
  return `mcr.microsoft.com/playwright:v${version}-noble`;
}

// Fails unless the installed Playwright is the lockfile's and this container has the Chromium build
// that version launches.
function main() {
  const require = createRequire(join(root, 'package.json'));
  const locked = lockedPlaywrightVersion();
  const installed = require('playwright/package.json').version;
  const executable = require('playwright').chromium.executablePath();
  console.log(`Playwright ${installed} installed; lockfile ${locked}; Chromium ${executable}`);
  if (installed !== locked)
    throw new Error(`Run npm ci: Playwright ${installed} is not ${locked}.`);
  if (!existsSync(executable)) {
    throw new Error(
      `This container has no Chromium for Playwright ${locked}. Use ${playwrightImage(locked)}.`,
    );
  }
}

if (resolve(process.argv[1] ?? '') === import.meta.filename) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
