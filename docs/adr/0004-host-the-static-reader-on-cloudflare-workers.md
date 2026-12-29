# 0004: Host the static reader on Cloudflare Workers, with browser-only player data

- Status: Accepted
- Date: 2026-12-29
- Supersedes: [0003](0003-host-a-static-reader-with-browser-only-player-data.md)
- Superseded by: None
- Status note: The notice release was published to the old address on December 29, 2026, in [run 52581295407](https://github.com/wintermuted/litrpg-cyoa/actions/runs/52581295407) (Pages deployment 8938282485). The old address stops serving the app on March 29, 2027, and [#243](https://github.com/wintermuted/litrpg-cyoa/pull/243) deletes the Pages deploy, so nothing else publishes there. Retiring the old address after the 90 days, under "The old address serves the app with a notice for 90 days", is still to come in [#231](https://github.com/wintermuted/litrpg-cyoa/issues/231).

## Context

[0003](0003-host-a-static-reader-with-browser-only-player-data.md) recorded the reader as a static site with no backend, deployed to GitHub Pages at `https://wintermuted.github.io/litrpg-cyoa/`, keeping every player's data in the browser's `localStorage`.

Google Safe Browsing flagged `wintermuted.github.io` as phishing ([wintermuted/corpo#403](https://github.com/wintermuted/corpo/issues/403)). Every app on that host shares its origin, so they share the flag. The owner decided to move every app off it ([wintermuted/corpo#407](https://github.com/wintermuted/corpo/issues/407)). corpo's [ADR 0008](https://github.com/wintermuted/corpo/blob/main/docs/adr/0008-host-each-app-on-cloudflare-workers-with-one-shared-deploy-token.md), which supersedes its ADR 0007, hosts each app as its own Cloudflare Worker at a subdomain of `jnyeholt.io`, deployed from GitHub Actions with one Cloudflare token that the app repositories share. Its [hosting runbook](https://github.com/wintermuted/corpo/blob/main/hosting/README.md) gives the steps.

litrpg-cyoa moved in [#231](https://github.com/wintermuted/litrpg-cyoa/issues/231), under Feature [#227](https://github.com/wintermuted/litrpg-cyoa/issues/227):

- [#230](https://github.com/wintermuted/litrpg-cyoa/pull/230) added "Back up all data" and "Restore from backup", because browser storage belongs to an origin and a reader's progress doesn't follow the app to a new address.
- [#232](https://github.com/wintermuted/litrpg-cyoa/pull/232) made the build take its address from one setting, `SITE_URL`.
- [#233](https://github.com/wintermuted/litrpg-cyoa/pull/233) added the Worker's configuration from corpo's template, and a 404 page.
- [#235](https://github.com/wintermuted/litrpg-cyoa/pull/235) limited the service worker's navigation fallback to the reader's page, so returning readers reach that 404 page.
- [#236](https://github.com/wintermuted/litrpg-cyoa/pull/236) and [#237](https://github.com/wintermuted/litrpg-cyoa/pull/237) deployed it from CI and stopped deploying to Pages.

It went live at `https://litrpg-cyoa.jnyeholt.io/` on December 29, 2026, and the runbook's checks passed there, including a backup made at the old address restoring at the new one.

## Decision

We will keep shipping the reader as a static site, with no app server, accounts or backend, and host it as a static Cloudflare Worker at `https://litrpg-cyoa.jnyeholt.io/`, adopting corpo's ADR 0008. Player data stays in the browser.

- **What's served.** CI's `build` and `site` jobs in [`deploy.yml`](../../.github/workflows/deploy.yml) assemble `site/`: the reader's build from `dist/apps/reader`, with the WCAG checks badge at `badges/accessibility.json`. [`wrangler.jsonc`](../../wrangler.jsonc) serves that folder with no Worker script, at the custom domain only (`"workers_dev": false`) and with no previews (`"preview_urls": false`). The reader routes with the URL's hash, so any other path is a missing page, which gets `404.html` with a 404 status (`"not_found_handling": "404-page"`). [`apps/reader/public/_headers`](../../apps/reader/public/_headers) sets ADR 0008's baseline security headers.
- **One address for every build.** The `build` job sets `SITE_URL=https://litrpg-cyoa.jnyeholt.io/` for every CI build, pull requests included, so CI checks the build production gets. The site's URLs stay relative, so the same build works at a domain's root and under any path.
- **Production deploys from CI.** On a push to `main`, the `cloudflare` job deploys the `site` artifact with Wrangler once the `site` job has assembled it. It skips itself when its commit is no longer `main`'s head or its run has a later attempt, so an older run never replaces a newer deploy. The `cloudflare-health` job then checks the home page, the manifest, the service worker, the badge and the 404 page without the token. A failed deploy fails `main`'s CI.
- **The token stays away from untrusted code.** The Cloudflare token and account ID are in the `cloudflare` environment, which only `main` can use. The `cloudflare` job is the only job that uses it, and it runs only Wrangler, at the version the lockfile pins, on the artifact CI built: no `npm ci`, no repository scripts and no pull request code, and never on `pull_request`. [`tools/cloudflare-deploy.test.mjs`](../../tools/cloudflare-deploy.test.mjs) checks these rules.
- **Player data stays in the browser.** As in 0003, saves, Undo history, ending collections, campaign and Delve progress, Battler records and settings stay in the browser's `localStorage` under `litrpg-cyoa` keys. They leave the device only when the player exports a save or backs everything up. A backup is one file in the shared `{app, schemaVersion, exportedAt, data}` format, which readers restore in another browser or at another address.
- **The old address serves the app with a notice for 90 days,** as ADR 0008's decision 6 says for apps with saved data. The last release at `https://wintermuted.github.io/litrpg-cyoa/` is built once for that address, by a manual run of the `pages` job. It shows a notice that links to the new address and asks readers to back up there and restore here, and its update prompt says the app has moved. It's a link the reader chooses, with no automatic redirect. Nothing else deploys to Pages. After the 90 days, the old address becomes a notice page, and its service worker's URL serves a replacement that deletes the reader's caches and unregisters itself.

## Alternatives considered

corpo's ADR 0008 weighs the alternatives for every app: Workers Builds, a separate Cloudflare account, a token per repository, `jnyeholt.dev`, GitHub Pages with a custom domain, Netlify, one host with a path per app, Cloudflare Pages, and previews on a `jnyeholt.io` subdomain.

- **Moving readers' progress automatically.** The two addresses are different origins, so the new one can't read the old one's storage. Sending progress between them would need a server or a link that carries it, which 0003's browser-only model rules out. A backup file the reader moves keeps the data on their device.

## Consequences

- The reader no longer shares `wintermuted.github.io`'s origin or its Safe Browsing flag. A flag on `litrpg-cyoa.jnyeholt.io` would block it, and ADR 0008's decision 7 says what to do then, starting with removing the Worker's custom domain.
- There's now a hosting account and a long-lived, account-wide token shared with the other app repositories. Review any change to a job that uses the `cloudflare` environment against the token rules above. Rolling back a bad deploy happens in Cloudflare (the Worker's **Deployments** tab, or `npx wrangler rollback`), followed by a fix on `main` ([runbook](https://github.com/wintermuted/corpo/blob/main/hosting/README.md#rollback)).
- Progress made at the old address stays there. Each reader has to back it up and restore it at the new address, and progress that isn't moved before the old address retires is lost.
- The service worker at the old address keeps serving its cached reader until a release replaces it, and it waits for the reader to accept an update. That's why the notice release's update prompt says the app has moved, and why the old service worker's URL is replaced after the 90 days.
- Pull requests get no hosted preview. CI builds each one for production's address and checks it at a domain's root and under a path.
- The badge is published with the site it describes, so the README and the [accessibility statement](../accessibility.md) read it from `https://litrpg-cyoa.jnyeholt.io/badges/`.
- 0003's other consequences still apply. There's no server to operate or secure. The reader works offline once loaded. No player data or account is sent to a service, which keeps the Kids' Adventures privacy promise. There's no sync between devices, so players back up what they want to keep. Saves are limited by browser storage quotas, and they're validated and migrated when loaded, since they can outlive the book version they were made with.
- Adding anything that needs a server, such as accounts, sync, shared leaderboards, analytics or hosted model calls, needs a new ADR that supersedes this one.
