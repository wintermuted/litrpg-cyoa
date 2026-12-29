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
  assert.ok(
    job('cloudflare-health').includes(`check robots.txt 200 'Sitemap: ${address}sitemap.xml'`),
  );
  assert.ok(job('cloudflare-health').includes(`check sitemap.xml 200 '<loc>${address}</loc>'`));
  assert.ok(job('cloudflare-health').includes(`if [ "$result" = "301 ${address}$2" ]; then`));
  assert.ok(job('build').includes(`SITE_URL: ${address}\n`));
});

// Each rule in public/_redirects is checked live, without following it, so a rule Cloudflare
// ignores fails the deploy's health check.
test('the health check checks every redirect in _redirects', () => {
  const redirects = readFileSync(join(root, 'apps', 'reader', 'public', '_redirects'), 'utf8')
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => line.trim().split(/\s+/));
  const health = job('cloudflare-health');
  assert.match(
    health,
    /result="\$\(curl -s -o \/dev\/null -w "%\{http_code\} %\{redirect_url\}" "\$url" \|\| true\)"/,
  );
  assert.ok(redirects.length > 0);
  for (const [source, destination] of redirects)
    assert.ok(
      health.includes(`moved ${source.slice(1)} '${destination.slice(1)}'\n`),
      `${source} is checked`,
    );
});

// A shallow clone dates every file to the newest commit, so the build would leave lastmod out.
test("the build checks out the full history, for the sitemap's lastmod", () => {
  assert.match(job('build'), /- uses: actions\/checkout@v4\n {8}with:\n {10}fetch-depth: 0\n/);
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

// The old address keeps the notice release until it's retired (corpo's hosting runbook, steps 4
// and 6), so nothing publishes to GitHub Pages any more.
test('nothing deploys to GitHub Pages', () => {
  assert.ok(!jobIds().includes('pages'));
  for (const { name, text } of workflows)
    assert.doesNotMatch(
      text,
      /configure-pages|upload-pages-artifact|deploy-pages|pages: write/,
      name,
    );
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
