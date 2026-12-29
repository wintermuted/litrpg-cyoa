# Accessibility statement for Lit RPG Adventures

[![WCAG 2.2 AA checks](https://img.shields.io/endpoint?url=https%3A%2F%2Fwintermuted.github.io%2Flitrpg-cyoa%2Fbadges%2Faccessibility.json)](https://github.com/wintermuted/litrpg-cyoa/actions/workflows/deploy.yml?query=branch%3Amain)
[![Manual accessibility check: not yet](https://img.shields.io/badge/manual_check-not_yet-6e7781)](#manual-checks)

Lit RPG Adventures should be usable by everyone, including people who use a keyboard, a screen reader, zoom or reduced motion. This statement says what we check, what we know doesn't work yet and how to tell us about a barrier.

Last updated: December 29, 2026.

## Target

Lit RPG Adventures aims to meet the [Web Content Accessibility Guidelines (WCAG) 2.2](https://www.w3.org/TR/WCAG22/) at Level AA, following the wintermuted accessibility standard. That means every Level A and Level AA success criterion, on every page and in every state you can reach, in the light, dark and sepia themes, in Kids' Adventures, and in the author tools that `?debug` turns on.

## Conformance status

Lit RPG Adventures hasn't been evaluated against every WCAG 2.2 Level A and AA success criterion, so we don't claim that it conforms. Its checks are below. Passing them doesn't mean it conforms.

## Automated checks

These checks run on every pull request and every push to `main`, and any violation fails the run. The checks badge at the top shows whether the page scans passed for the build the site at `https://wintermuted.github.io/litrpg-cyoa/` shows. Pushes to `main` now deploy to `https://litrpg-cyoa.jnyeholt.io/` instead, so until the badge reads from there ([#231](https://github.com/wintermuted/litrpg-cyoa/issues/231)), it describes the last build deployed to the old address. [The latest results](https://github.com/wintermuted/litrpg-cyoa/actions/workflows/deploy.yml?query=branch%3Amain) list each check.

| Check       | What it covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Static lint | The standard's 27 jsx-a11y rules, on every `.tsx` file, with the plugin's other correctness rules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Pages       | 28 screens, each checked with axe against the WCAG 2.0, 2.1 and 2.2 Level A and AA rules in the light, dark and sepia themes, with reduced motion, at 1280 by 720 CSS pixels: the library and its Reading and Sound settings, a backup download, a backup about to be restored and a refused backup; a book's origin picker, story, equipped gear, a check and its result, and the Saves dialog; a book that doesn't exist and an empty save slot; a campaign and its adventure; Battler, a practice fight and its open combat log; Delve and the Daily Delve; the `?debug` Balance lab and enemy editor; Kids' Adventures' shelf, a kids' book and its spelling and counting puzzles; and the credits. On each screen, the same test checks that every text field, select and text area has a border with at least 3:1 contrast against what's behind it (WCAG 1.4.11), which axe doesn't check. Two more tests check the keyboard: the Saves dialog keeps focus while it's open and gives it back when it closes, and the combat log closes when focus leaves it, so it never covers the focused control (WCAG 2.1.2, 2.4.3 and 2.4.11). The server's 404 page, which is plain HTML outside the reader and follows the system's colour scheme, is checked with axe in the light and dark colour schemes. |

Lit RPG Adventures has no Storybook, so there are no component checks. The page scans check its components as its screens use them. The pseudo-locale checks open the same 28 screens, and the 404 page, in the `en-XA` and `en-Arab` pseudo-locales, at 1280 by 720 CSS pixels. Their build is the old address's last release, so each screen also shows the notice that the app has moved, and one more test backs up from the notice in each pseudo-locale. On each, they fail if the page, or a container that holds the main content such as the scrolling `.app-content`, scrolls sideways or cuts content off, and in `en-Arab` if a value such as a number or a name is drawn out of order. They also check that the story with the story map open, the Balance lab and the number pad fit a 360 by 740 CSS pixel touch phone.

Automated checks find only some barriers. They don't check:

- keyboard-only use and focus order beyond the two keyboard tests, and what a screen reader announces;
- 200% zoom, reflow at 320 CSS pixels wide, text spacing, the Text size and Line spacing settings, and full motion;
- whether names, labels and text alternatives make sense, only that they exist;
- states the page scans don't open, such as a fight in a story, dice rolls, level-ups, fight results, puzzle feedback, endings, the playtest panel and story map, damaged or full storage, the offline notices and an address that isn't a page;
- read-aloud and the game's sounds;
- axe rules outside the WCAG A and AA tags, such as best practices, AAA and experimental rules;
- browsers other than Chromium.

## Manual checks

In December 2026, a session went through the manual checklist on every page and state it could reach, 78 in all, in the light, dark and sepia themes, in Chromium, at 1280 by 900 CSS pixels, at 200% and 400% zoom and with a Pixel 7 emulated. It's recorded in [wintermuted/corpo#264](https://github.com/wintermuted/corpo/issues/264#issuecomment-8001362582), in a private repository, with a [layout re-check](https://github.com/wintermuted/corpo/issues/264#issuecomment-8014858494) of its scroll containers. The issues it opened here, [#200](https://github.com/wintermuted/litrpg-cyoa/issues/200) to [#203](https://github.com/wintermuted/litrpg-cyoa/issues/203) and [#210](https://github.com/wintermuted/litrpg-cyoa/issues/210), are fixed. It reviewed the browser's accessibility tree instead of using a screen reader, so it isn't a whole pass yet: someone still needs to try the main tasks with NVDA and VoiceOver and on a real phone.

## Known limitations

None known.

## Tested with

- **Browsers:** Chromium, in the automated checks and the session pass.
- **Themes and modes:** light, dark and sepia, in the stories, Kids' Adventures and the `?debug` author tools, in English, and right to left in the `en-Arab` pseudo-locale.
- **Viewports:** 1280 by 720 CSS pixels for the page scans, and a 360 by 740 touch phone for the pseudo-locale phone checks; 1280 by 900, 640 by 450, 320 by 256 and an emulated Pixel 7 in the session pass.
- **Assistive technology:** none yet. The session pass read the browser's accessibility tree; the manual checks will use NVDA with Firefox and VoiceOver with Safari.

Lit RPG Adventures relies on HTML, CSS, JavaScript and WAI-ARIA, and SVG, to work with your browser and assistive technology.

## Report a barrier

If something in Lit RPG Adventures stops you from using it, please tell us:

- [Open an issue](https://github.com/wintermuted/litrpg-cyoa/issues/new?labels=a11y&title=Accessibility%20barrier%3A%20). Say what you were trying to do, on which page, and which browser and assistive technology you use.

We'll add it to Known limitations and track the fix there.

## For contributors

### The checks

- **Lint.** `npm run lint` runs Oxlint with the standard's 27 jsx-a11y rules from [`.oxlintrc.a11y.json`](../.oxlintrc.a11y.json). That file is a copy of the one in corpo: keep it identical and put repo-specific options in [`.oxlintrc.json`](../.oxlintrc.json). There, `control-has-associated-label` looks four levels deep, so a link card named by its heading passes. The repo's `correctness` category also turns on other jsx-a11y rules. They aren't part of the standard, which says to fix them or turn them off:
  - `prefer-tag-over-role` is off. It asks for a native element in place of each ARIA role, but most roles here are deliberate: screen readers announce `role="status"` more consistently than `<output>`, and no native element fits an emoji group (`role="img"`), a node in the SVG story map (`role="button"`) or the health bar (`role="progressbar"`).
  - `no-noninteractive-tabindex` also allows a labelled `role="region"`, so a scrollable area can take keyboard focus.
  - A few lines turn off `no-noninteractive-tabindex` or `no-noninteractive-element-interactions` with a reason next to them: the focusable scrolling combat log, typing shortcuts on a group of buttons, and drop targets that also have a button.

  None of these is an exclusion: no standard rule or axe rule is turned off, and each pattern stays usable by keyboard and screen reader.

- **Pages.** `npm run test:a11y` builds the reader, serves the build with `vite preview` and runs [`apps/reader/e2e/a11y.spec.ts`](../apps/reader/e2e/a11y.spec.ts), which runs [axe](https://github.com/dequelabs/axe-core) through Playwright in Chromium on each screen in `SCREENS`, in [`apps/reader/e2e/screens.ts`](../apps/reader/e2e/screens.ts). To add a screen, add it there; the pseudo-locale checks use the same list. Each failure lists the axe rule, its impact and the selectors of the failing elements.

### Built in

Kids' Adventures was designed for screen readers, keyboards, reduced motion and contrast ([#99](https://github.com/wintermuted/litrpg-cyoa/issues/99)): its letter tiles and number pad have labels, live feedback and typing shortcuts, and read-aloud reads the story on request. The Motion reading setting follows the system's reduced-motion preference by default. Reduced motion turns off animations, transitions, smooth scrolling and combat effects.

### The checks badge

CI's `accessibility` job runs the page scans in a step of their own, and [`tools/a11y-badge.mjs`](../tools/a11y-badge.mjs), a copy of the standard's badge script that stays unchanged, turns Playwright's JSON report into a [Shields.io endpoint](https://shields.io/badges/endpoint-badge) file, such as `passing · 77 tests` or `failing · 2 of 77 tests`, and fails the job when the badge does. The `site` job puts the file at `badges/accessibility.json` in the built site, on pull requests too, and writes `failing · no scans ran` if the scans didn't run. Only a push to `main` deploys it, in the `cloudflare` job, which skips itself when its commit is no longer `main`'s head or its run has a later attempt, so the badge at <https://litrpg-cyoa.jnyeholt.io/badges/accessibility.json> always describes the site that's live. To deploy again, re-run the latest run on `main`. The old address, <https://wintermuted.github.io/litrpg-cyoa/badges/accessibility.json>, keeps the badge of its last deploy; only a manual run on `main` replaces it, in the `pages` job. A manual run builds and scans the old address's last release, with its notice that the app has moved on every screen, so that badge describes the notice too.

### Running the checks locally

```bash
npx playwright install chromium   # once, for the browser checks
npm run lint                      # jsx-a11y lint rules
npm run test:a11y                 # axe on every screen, in every theme
npm run test:pseudo-locale        # the same screens in the pseudo-locales, and the phone checks
```

### Keeping this statement current

The app's footer links to this statement as "Accessibility", on every page but a fight in Battler, which has no footer. Update the statement and its `Last updated` date in the pull request that changes what a check covers, fixes a known limitation or records a manual check, and add a newly filed barrier issue to Known limitations, as the standard's "Keeping the statement current" section says. Other `a11y` issues, such as badge, statement or check-coverage Tasks, don't go there.
