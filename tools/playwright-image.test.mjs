import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { playwrightImage } from './playwright-image.mjs';

const directory = resolve(import.meta.dirname, '..', '.github', 'workflows');
const workflows = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({
    name,
    text: readFileSync(join(directory, name), 'utf8').replaceAll('\r', ''),
  }));
const deploy = workflows.find(({ name }) => name === 'deploy.yml').text;

/** Returns a job's lines from deploy.yml, up to the next job. */
const job = (id) => {
  const start = deploy.indexOf(`\n  ${id}:\n`);
  assert.ok(start >= 0, `deploy.yml has a ${id} job`);
  const next = deploy.slice(start + 1).search(/\n {2}\S/);
  return next < 0 ? deploy.slice(start) : deploy.slice(start, start + 1 + next);
};

test("every Playwright image in the workflows is the lockfile's version", () => {
  const images = workflows.flatMap(({ name, text }) =>
    [...text.matchAll(/mcr\.microsoft\.com\/playwright:\S+/g)].map(([image]) => ({ name, image })),
  );
  assert.ok(images.length > 0);
  for (const { name, image } of images) {
    assert.equal(image, playwrightImage(), `${name} uses ${image}; update it with the lockfile`);
  }
});

test('the browser jobs run Chromium from the image, with a time limit', () => {
  for (const id of ['accessibility', 'pseudo-locales']) {
    const text = job(id);
    assert.ok(
      text.includes(
        `\n    container:\n      image: ${playwrightImage()}\n      options: --user 1001 --ipc=host\n`,
      ),
      `${id} runs in the Playwright image`,
    );
    assert.match(text, /\n {4}timeout-minutes: \d+\n/, `${id} has a timeout-minutes`);
    assert.ok(
      text.includes('\n      - run: node tools/playwright-image.mjs\n'),
      `${id} checks the image's Chromium`,
    );
  }
});

test('no workflow installs browsers or system libraries', () => {
  const installing = workflows
    .filter(({ text }) => /playwright install|install-deps|apt-get|apt install/.test(text))
    .map(({ name }) => name);
  assert.deepEqual(installing, []);
});
