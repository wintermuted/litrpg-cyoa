# 0003: Host a static reader with browser-only player data

- Status: Superseded
- Status note: Since [#178](https://github.com/wintermuted/litrpg-cyoa/issues/178), the workflow's `site` job adds the WCAG checks badge, `badges/accessibility.json`, to the build and uploads the Pages artifact on pull requests too. Only a push to `main` deploys it, in the `deploy` job, which skips itself when its commit is no longer `main`'s head or its run has a later attempt; a manual run doesn't deploy. Since [#228](https://github.com/wintermuted/litrpg-cyoa/issues/228), nothing in the code names the host: the build works at any path, and the address link previews use comes from the `SITE_URL` setting, which CI reads from the repository's Pages settings. Since [#231](https://github.com/wintermuted/litrpg-cyoa/issues/231)'s configuration change, `wrangler.jsonc` and `apps/reader/public/_headers` set up a Cloudflare Worker that serves the same static files with no Worker code, as corpo's [ADR 0008](https://github.com/wintermuted/corpo/blob/main/docs/adr/0008-host-each-app-on-cloudflare-workers-with-one-shared-deploy-token.md) decides. Since [#231](https://github.com/wintermuted/litrpg-cyoa/issues/231)'s deploy change, CI builds for that Worker's address, `https://litrpg-cyoa.jnyeholt.io/`, and each push to `main` deploys the `site` job's artifact there, in the `cloudflare` job, which runs only Wrangler. The old Pages address keeps its last deploy; only a manual run on `main` deploys there, in the `pages` job, building for the address in the Pages settings. [0004](0004-host-the-static-reader-on-cloudflare-workers.md) supersedes this ADR: it adopts ADR 0008 for hosting, and keeps the site static and player data in the browser.
- Date: 2026-12-29
- Supersedes: None
- Superseded by: [0004](0004-host-the-static-reader-on-cloudflare-workers.md)

## Context

This ADR backfills a decision that is already in force. It records the
hosting and persistence model as it stands; the reasons below are
reconstructed where marked.

The first version of the site,
[5a16b84](https://github.com/wintermuted/litrpg-cyoa/commit/5a16b845a6654632b7a918307484936dc8975aef)
(2026-12-13), describes itself as a "Static Vite + React + TypeScript site
that compiles Markdown/YAML books at build time", with autosave, Undo, save
slots and export, and "a GitHub Pages workflow". That workflow already built
the site and published it with `actions/upload-pages-artifact` and
`actions/deploy-pages` on pushes to `main`. The model has not changed since:

- [`.github/workflows/deploy.yml`](../../.github/workflows/deploy.yml) runs the
  checks and build on every pull request and push, uploads `dist/apps/reader`
  only from `main`, and deploys it to the `github-pages` environment. The site
  is served at <https://wintermuted.github.io/litrpg-cyoa/>.
- [`apps/reader/vite.config.ts`](../../apps/reader/vite.config.ts) uses a
  relative `base` "so the site works from any GitHub Pages sub-path", and
  since [#16](https://github.com/wintermuted/litrpg-cyoa/pull/16) builds a
  service worker that precaches the compiled books so the reader works
  offline.
- [`apps/reader/src/ui/storage.ts`](../../apps/reader/src/ui/storage.ts)
  keeps autosaves, Undo history, manual save slots, ending collections and
  campaign saves in `localStorage` under `litrpg-cyoa:` keys, and
  [`apps/reader/src/ui/delveStorage.ts`](../../apps/reader/src/ui/delveStorage.ts)
  does the same for Delve. Battler records, the reading, sound and language
  settings, and the Kids' Adventures skill level are also kept in
  `localStorage`. Players move saves between browsers by exporting and
  importing JSON files ([Saves](../story-format.md#saves)).
- The [`README.md`](../../README.md) says twice that "There is no backend".
  The reader's only `fetch` call loads its own audio files
  ([`apps/reader/src/audio/player.ts`](../../apps/reader/src/audio/player.ts)).

No commit, pull request or document records why the site was built as a
static site or why GitHub Pages was chosen as the host. One related reason is
recorded for Kids' Adventures: the
[roadmap](../kids-roadmap.md#principles) makes it "Private by design", with no
accounts or analytics and progress kept on the device, and
[`.github/instructions/reader.instructions.md`](../../.github/instructions/reader.instructions.md)
requires it to stay account-free and on-device. The following rationale is
reconstructed: a static site on GitHub Pages needs no server to run, secure
or pay for, deploys from the same workflow as CI, and keeps every player's
data on their own device.

## Decision

We will ship the reader as a static site, built by Vite and deployed to
GitHub Pages from `main` by `.github/workflows/deploy.yml`, with no app
server, accounts or backend. Player data, including saves, Undo history,
ending collections, campaign and Delve progress, Battler records and
preferences, stays in the browser's `localStorage` and leaves the device only
when the player exports a save file.

## Consequences

- There is no server to operate or secure. A pull request runs the same
  checks and build as `main` but never deploys.
- The reader works offline once loaded, and the relative base path lets it
  run from any sub-path.
- No player data or account is sent to a service, which keeps the Kids'
  Adventures privacy promise without extra infrastructure.
- There is no sync or cloud backup between devices. Clearing site data or
  browser storage eviction can remove saves, so players must export saves
  they want to keep, as the README warns.
- Saves are limited by browser storage quotas. Undo history is capped at 50
  moves and 512 KB per book (`MAX_UNDO` and `MAX_UNDO_BYTES` in
  `storage.ts`), and the reader retries without Undo when storage is full.
- A content or code change reaches players only through a new deploy, while
  their saves stay in the browser. Saves can outlive the book version they
  were made with, so they are validated and migrated when loaded, and the
  README tells players to export a backup before updating.
- Hosting is tied to GitHub Pages through `deploy.yml` and the
  `github-pages` environment. Moving to another host means changing the
  workflow and checking the base path and service worker scope.
- Adding anything that needs a server, such as accounts, sync, shared
  leaderboards, analytics or hosted model calls, needs a new ADR that
  supersedes this one.
