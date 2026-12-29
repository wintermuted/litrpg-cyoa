import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

// The Cloudflare token can replace any Worker in the account, so corpo's hosting runbook keeps it
// away from untrusted code: only the deploy job reads it, only on pushes to main, and that job runs
// nothing but Wrangler on the site CI assembled.
// https://github.com/wintermuted/corpo/blob/main/hosting/README.md#rules-for-the-cloudflare-token

const root = resolve(import.meta.dirname, '..');
const directory = join(root, '.github', 'workflows');
const workflows = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => ({
    name,
    text: readFileSync(join(directory, name), 'utf8').replaceAll('\r', ''),
  }));
const deploy = workflows.find(({ name }) => name === 'deploy.yml').text;
const wrangler = readFileSync(join(root, 'wrangler.jsonc'), 'utf8');

/** Returns a job's lines from deploy.yml, up to the next job. */
const job = (id) => {
  const start = deploy.indexOf(`\n  ${id}:\n`);
  assert.ok(start >= 0, `deploy.yml has a ${id} job`);
  const next = deploy.slice(start + 1).search(/\n {2}\S/);
  return next < 0 ? deploy.slice(start) : deploy.slice(start, start + 1 + next);
};

/** Returns the ids of deploy.yml's jobs, in order. */
const jobIds = () =>
  [...deploy.slice(deploy.indexOf('\njobs:\n')).matchAll(/^ {2}([\w-]+):$/gm)].map(([, id]) => id);

/** The Worker's address, from the route in wrangler.jsonc. */
const address = `https://${/"pattern": "([^"]+)"/.exec(wrangler)[1]}/`;

/** The folder the Worker serves, from `assets.directory` in wrangler.jsonc, such as `site`. */
const assets = /"directory": "\.\/([^"]+)"/.exec(wrangler)[1];

test('only the cloudflare job reads the Cloudflare token or its environment', () => {
  const cloudflare = job('cloudflare');
  for (const { name, text } of workflows) {
    const outside = name === 'deploy.yml' ? text.replace(cloudflare, '') : text;
    assert.doesNotMatch(outside, /CLOUDFLARE_API_TOKEN|name: cloudflare\b/, name);
  }
  assert.match(cloudflare, /\n {6}name: cloudflare\n/);
  assert.match(cloudflare, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
});

test('the cloudflare job deploys only pushes to main, and runs only Wrangler', () => {
  const cloudflare = job('cloudflare');
  assert.match(
    cloudflare,
    /\n {4}if: .*github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' \}\}\n/,
  );
  assert.deepEqual(
    [...cloudflare.matchAll(/uses: (\S+)/g)].map(([, action]) => action),
    ['actions/checkout@v4', 'actions/setup-node@v4', 'actions/download-artifact@v4'],
  );
  assert.match(cloudflare, /persist-credentials: false/);
  assert.match(cloudflare, /sparse-checkout: \|\n {12}wrangler\.jsonc\n {12}package-lock\.json\n/);
  assert.doesNotMatch(cloudflare, /npm (ci|install|run|test)|\bnx\b|tools\//);
  assert.match(cloudflare, /npx --yes "wrangler@\$version" deploy\n/);
  assert.match(cloudflare, /\n {6}queue: max\n/);
});

test('the deploy, its health check and every build use the address in wrangler.jsonc', () => {
  assert.equal(address, 'https://litrpg-cyoa.jnyeholt.io/');
  assert.ok(job('cloudflare').includes(`\n      url: ${address}\n`));
  assert.ok(job('cloudflare-health').includes(`url="${address}$1"`));
  assert.ok(job('cloudflare-health').includes(`'property="og:url" content="${address}"'`));
  assert.ok(job('build').includes(`|| '${address}' }}\n`));
});

test('the health check retries a connection error and checks each page by its text', () => {
  const health = job('cloudflare-health');
  assert.match(
    health,
    /status="\$\(curl -s -o response -w "%\{http_code\}" -L "\$url" \|\| true\)"/,
  );
  assert.match(health, /if \[ "\$status" = "\$2" \] && grep -qF -- "\$3" response; then/);
  assert.doesNotMatch(health, /environment:|secrets\./);
});

test('the site job uploads the folder the Worker serves, which the deploy downloads', () => {
  assert.match(job('site'), new RegExp(`\n {10}name: site\n {10}path: ${assets}\n`));
  assert.match(job('cloudflare'), new RegExp(`\n {10}name: site\n {10}path: ${assets} `));
});

test('GitHub Pages deploys only from a manual run on main', () => {
  const manualOnMain =
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'";
  assert.ok(job('pages').includes(`&& ${manualOnMain} }}\n`));
  assert.ok(
    job('site').includes(`if: ${manualOnMain}\n        uses: actions/upload-pages-artifact`),
  );
  assert.ok(job('build').includes("if: github.event_name == 'workflow_dispatch'\n"));
  for (const id of jobIds().filter((id) => id !== 'pages'))
    assert.doesNotMatch(job(id), /deploy-pages/, id);
});

// The cloudflare job deploys pushes only, so the notice never reaches the new address.
test('only a manual run builds and scans the moved notice, pointing at the new address', () => {
  const notice =
    /\n {6}- name: Turn on the moved notice\n {8}if: github\.event_name == 'workflow_dispatch'\n {8}run: \|\n {10}echo "MOVED_TO=(\S+)" >> "\$GITHUB_ENV"\n {10}echo "MOVED_STOP_DATE=\$\(date -u -d '\+90 days' \+%F\)" >> "\$GITHUB_ENV"\n/;
  for (const id of ['build', 'accessibility']) assert.equal(notice.exec(job(id))?.[1], address, id);
  assert.equal(deploy.match(/MOVED_/g).length, 4);
});

test('CI needs every other job, so the required check covers the deploys', () => {
  const needs = /\n {4}needs: \[([^\]]+)\]/
    .exec(job('ci'))[1]
    .split(',')
    .map((id) => id.trim());
  assert.deepEqual(
    needs.toSorted(),
    jobIds()
      .filter((id) => id !== 'ci')
      .toSorted(),
  );
});
