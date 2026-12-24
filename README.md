# Lit RPG Adventures

A static website for writing and playing lightweight lit-RPG choose-your-own-adventure books. You write each book as Markdown and YAML files, and readers play it in the browser. Their character sheet tracks stats and inventory, and dice decide the skill checks.

**Play:** https://wintermuted.github.io/litrpg-cyoa/

[Credits](https://wintermuted.github.io/litrpg-cyoa/#/credits)

## Features

- **Stats and inventory** on a live character sheet, with min/max clamping.
- **Character origins** with different starting stats, items and story choices.
- **Shareable seeded runs** with the original seed and origin shown in the reader.
  Copy run link shares a fresh start for that book; Start from seed accepts an unsigned
  32-bit decimal seed (0 through 4294967295) and an optional origin. Links use
  `#/book/sunken-vault?seed=42&origin=smuggler`; parameters before the hash are also
  accepted. Opening a link only previews the start: your run and autosave remain
  untouched until you confirm. Cancel returns to the library, where Continue resumes
  your saved run (or Start opens a fresh adventure if none is in progress).
  Manual save slots and ending collections are never cleared. Seeds reproduce rolls
  only with the same book version, origin and choices, not a saved position or forced
  debug rolls. Older saves still load, but cannot be shared because they did not store
  their original seed; start a new run to enable sharing. Share links omit debug and
  unrelated URL parameters.
- **Equippable gear** with stat bonuses and penalties that affect choices, checks and combat.
- **Ending collections** that remember discovered endings across runs without spoiling the rest.
- **Continue playing** gathers active book, campaign and Delve runs above the existing shelves.
  Book cards resume the active autosave or the newest active manual slot. Campaign cards open the
  current adventure, and the Delve card opens the saved seed. The shelf is hidden when there is
  nothing to resume.
- **Library progress** shows book run status, named endings found and a Continue or Start action.
  Progress stays in this browser; incompatible older saves are left intact, and books without
  named endings simply show their run status. The library only reads progress, including in `?debug`.
- **Kids' Adventures** at `#/kids` is a separate shelf for books marked for kids. An adult chooses
  Level 1 or Level 2; the app never asks for a child's age. Kids mode stores only the selected
  skill level (`litrpg-cyoa:kids:skill-level`) and story progress (`litrpg-cyoa:<book-slug>:auto`)
  in this browser. Progress includes the current story state and bounded Undo snapshots; entered
  answers, accounts, child identifiers and analytics are not stored or collected. Reading-setting
  changes made in Kids' Adventures apply for the visit and are not saved. There is no backend.
  **Read-aloud** 🔊 buttons read the story and its choices, clues, the word being built and math
  problems when a child taps them. They use the browser's built-in speech with an on-device English
  voice only, so no text is sent online and nothing extra is stored. They follow the Sound on/off
  setting and are hidden when sound is off or the browser has no on-device voice; the kids shelf
  tells a grown-up which applies.
  See the [Kids' Adventures roadmap](https://github.com/wintermuted/litrpg-cyoa/blob/5649874ab4b509dd607f3bf0d4b45b323a74e058/docs/kids-roadmap.md).
- **Reading settings** for app-wide text size, line spacing, light/dark/sepia themes and reduced
  motion. Theme and motion follow your system preference by default and update when it changes.
  Open the keyboard-accessible Reading settings disclosure in the footer, which stays visible
  below the library and every book, to
  override them. Reduced motion disables animations, transitions and smooth passage scrolling.
  Preferences persist separately in browser storage; they never change game saves or book versions.
- **Music and sound effects** (on by default; audio starts after your first click or key press): looping exploration and battle music, plus short
  cues for choices, dice, hits, misses, healing, victory, defeat, level-ups, trades and endings.
  Turn sound off and adjust music and effects volume in the Sound settings. Undo and loading
  change the music without replaying effects. Books can choose tracks per book, for combat
  and per passage ([details](docs/story-format.md#music-and-sound)). All audio is CC0 (see Credits).
- **Install and read offline:** on HTTPS (or localhost), use your browser's Install app or
  Add to Home Screen action. Wait for **Ready offline** on your first online visit before
  disconnecting. The complete bundled library, compiled books and portraits are cached,
  including books you have not opened yet. Music and sound effects (about 5.6 MB) are not
  precached: each file downloads the first time it plays and is then cached for offline use.
  Install is optional; offline reading also
  works in a normal browser tab. Browser storage eviction or clearing site data removes
  offline assets (and may remove saves); export important saves separately.
- **Safe app updates:** new versions download in the background and show **Update available**.
  Choose **Later** to keep the current run open or **Reload to update** at a stopping point.
  Updating reloads open reader tabs and uses existing autosaves; it never edits or clears
  `localStorage`, manual saves or ending collections. An updated book may not accept an
  older save, so export a backup before updating a long-running adventure.
- **Flags** for story state, plus conditional text and choices that are hidden or locked until a condition is met.
- **Dice and skill checks** such as `dex + 2d6 >= 9`, with an animated result.
- **Round-based combat** against enemy stat blocks in a JRPG-style battle screen: enemies stand on a battlefield
  (CC0 forest clearing, see Credits) and Attack, Defend, Use item, Flee and your portrait and health sit in a bottom
  command panel, with action icons from the open-source [Lucide](https://lucide.dev) (ISC) set. Each combat message appears briefly as a toast at the top of the screen, and the full combat log opens
  in a left sidebar. Natural 20 attack rolls are critical hits (always hit, damage dice rolled twice) and natural 1s
  are fumbles (always miss), on both sides. Hits, misses, critical hits, fumbles, damage and healing numbers, guarding, and victory, defeat and escape banners
  animate on screen using the open-source [Motion](https://motion.dev) (MIT) and
  [canvas-confetti](https://github.com/catdad/canvas-confetti) (ISC) libraries; reduced-motion settings turn them
  off. Enemies can [telegraph heavy attacks, enrage, heal or retreat](docs/story-format.md#combat-encounters);
  Defend can help against an incoming heavy attack. Combat items can heal, cure statuses
  such as poison, inflict statuses on an enemy, or grant temporary player buffs. The same screen is used in stories
  and Battler, and Battler results appear in a card on the battlefield.
  [Timed statuses](docs/story-format.md#timed-combat-statuses) such as poison, bleed, stun and weakened
  show their remaining rounds in combat; the Cave rat can poison on hit.
  [Player skills](docs/story-format.md#player-skills) unlock through origins or leveling
  and can heal, strike, buff or debuff. Skills can combine effects in one action;
  a skill that strikes only inflicts its debuffs on a hit. Cooldowns and per-fight limits are optional.
  Stories can stage ordered groups of up to eight enemies, select targets, and track each enemy's
  health and abilities independently; fleeing uses the highest difficulty among the living enemies.
  [Elemental damage](docs/story-format.md#elemental-damage) lets gear and strikes deal fire, frost,
  lightning or poison damage; enemies can be weak to, resist or be immune to an element, and the log calls out
  super-effective, resisted and immune hits. The Sunken Vault's torch is a fire weapon, and its goblin is weak to fire.
- **Battler** at `#/battler`: pick a story opponent and its book's character
  or origin. Story enemies based on [stock templates](docs/story-format.md#combat-encounters)
  default to their authored level but can be practiced at levels 1–10; inline enemies have fixed stats.
  Or choose a stock enemy at level 1–10
  with a default practice character who carries a Battle tonic. For stock fights, customize
  maximum health (1–100), strength and dexterity (0–20), starting item quantities (0–10),
  skills, and weapon element. **Reset to default** restores the original loadout.
  Custom setups travel with the fight link but do not count toward bestiary records.
  Preview estimated win/loss odds and average rounds
  from seeded, attack-only practice fights (the simulation never uses items). Then enter a full-screen battlefield with
  the enemy on the field and your commands and health in a bottom panel.
  Copy a single fight's link to share its setup and seed. The same actions with the
  same seed produce the same rolls; choose **Rematch (same dice)** to replay or
  **New dice** for a fresh seed. After a single fight, see rounds, damage dealt and
  taken, hit rate, both sides' critical hits and fumbles, healing items used, and your
  best and worst natural attack rolls. Return to Battler to change your setup.
  Each fight and rematch restores starting
  stats and inventory; practice never reads or writes story saves, ending collections
  or campaign progress. The arena uses the same combat engine, controls and log as
  in-story encounters, without story passage effects, triggers or level-up prompts.
  Or start a **Gauntlet**: five seeded encounters at rising levels. Health, items, and
  reward bonuses carry forward between fights. Fleeing is disabled, and leaving or
  reloading the arena ends the current run. Share the arena URL to replay its lineup.
  Filter the bestiary by source and fight status, or sort by name, starting HP or fight count.
  Undefeated means fought at least once with no losses across levels or origins.
  Unfought portraits are silhouettes and list stats stay unknown until your first fight;
  battle setup always shows the full stats, but elemental weaknesses and resistances appear only after
  your first fight (the Balance lab always lists them). Filters and sorting stay in place when you return
  from a fight, and reset when you leave Battler or reload. The bestiary tracks practice results by opponent and setup,
  with alternate story enemy levels recorded separately from the authored level. Gauntlet tracks finished
  runs and your personal best. Battler records are stored in this browser and can be
  reset without affecting story or campaign saves.
- **[Delve](docs/delve.md)** at `#/delve`: explore five seeded floors with branching
  fights, treasure, camps, merchants, and a risky skill check. Carry health, items,
  and gold to the guardian. Share a seed to replay the layout, or return to resume
  your saved run. Delve progress and records are separate from story and Gauntlet saves.
  **Daily Delve** uses one shared seed per UTC day and keeps its save and personal best separate.
- **XP and leveling** from passage rewards and combat victories, with configurable thresholds and a level-up screen to spend stat points.
- **Triggers** such as "if health drops to 0, go to the death passage".
- **Autosave, undo, three save slots and export/import** of saves, all stored in `localStorage`. There is no backend.
  Undo survives reloads and reopening the app, including offline. Each book's autosave
  stores up to 50 previous moves within a 512 KB undo budget (oldest snapshots are dropped).
  Starting or confirming a new run clears undo; cancelling an origin or seed picker keeps it.
  Older saves load without undo, and incompatible snapshots are discarded after book updates.
  Manual slots and exported saves keep their existing format without undo history.
  If storage fills up, the reader tries saving the current run without history and shows
  a warning; if that also fails, export a save before closing.
- **Hidden author playtesting:** passage jumps, live state edits and forced check/combat dice, enabled with `?debug`.
- **Build-time validation:** broken links, typos in names, unreachable passages and syntax errors fail the build with the file and line.

## Writing a book

Create `books/<your-book>/book.yaml` and one or more `.md` files:

```markdown
## gate

A guard blocks the gate. You have {{gold}} gold.

[[Bribe her -> inside | req: gold >= 3]]
{check: dex + 2d6 >= 9 -> inside | caught | Sneak past}
```

See [docs/story-format.md](docs/story-format.md) for the full syntax, [books/sunken-vault](books/sunken-vault) for a complete dungeon example and [books/gull-point-light](books/gull-point-light) for a short mystery driven by clues, favors and time instead of combat. Books can be chained into campaigns where decisions carry forward; see [docs/campaign-format.md](docs/campaign-format.md) and [campaigns/gull-point](campaigns/gull-point/campaign.yaml). [campaigns/orrery-job](campaigns/orrery-job/campaign.yaml) is a branching heist where each lead you follow closes another. [campaigns/tidewardens](campaigns/tidewardens/campaign.yaml) follows The Sunken Vault with [The Tide Bell](books/sunken-vault-bell), where the chalice, sigil, gold and the chapel guard's trust you carry out of the vault change how the sequel plays.

## Playtesting

Add `?debug` **before the hash** in the reader URL, for example
`http://localhost:5173/?debug#/book/sunken-vault`. The author panel can jump to any
passage, edit stats/inventory/flags as JSON, edit XP and level, and force dice to
their minimum, maximum or an exact value. A story map shows every passage and outcome;
select a passage to jump there, or use **Test this fight** on a combat passage to
open a fresh Battler fight in a new tab with your current origin, if known.
With `?debug` on, open **Balance lab** from Battler (`/?debug#/battler/lab`)
to compare seeded win rates and average rounds by stock enemy level and by story
origin at authored levels or a selected level for template-backed enemies. Each cell links to its practice fight; the lab flags very easy and
near-impossible matchups. Open **Live enemy editor** from either screen
(`/?debug#/battler/editor`) to edit a stock, story, or blank enemy, preview its
win odds against a chosen character, and copy YAML. Edited practice fights can
be shared without `?debug` and do not count toward bestiary records. Normal
readers never see the panel, map, lab, or editor.
Debug sessions support in-memory undo but never overwrite autosave or its undo history.
Remove `?debug` to return to normal rolls; forced dice settings are never saved.
See [playtest details](docs/story-format.md#author-playtesting) for entry and dice rules.

## Development

See [agent behavior evals](evals/README.md) for comparing repository instruction changes, and the
[architecture decision records](docs/adr/README.md) for the decisions behind the project's structure.

```
nvm use      # or fnm use: Node 26, the line in .nvmrc
npm install
npm run dev
```

| Command                                   | What it does                                                                        |
| ----------------------------------------- | ----------------------------------------------------------------------------------- |
| `npm run dev`                             | Dev server. Reloads when you save a book and shows validation errors in an overlay. |
| `npm test`                                | Engine, parser and compiler tests, plus a check that every bundled book compiles.   |
| `npm run build`                           | Type-checks and builds the static site into `dist/apps/reader/`.                    |
| `npm run preview`                         | Serves the built reader locally.                                                    |
| `npm run lint` / `npm run typecheck`      | Oxlint / TypeScript.                                                                |
| `npm run lint:css`                        | Stylelint: flags physical CSS. See Internationalization.                            |
| `npm run test:a11y`                       | Axe checks of the built reader's screens in every theme. See Accessibility.         |
| `npm run test:pseudo-locale`              | Checks every screen in the pseudo-locales. See Internationalization.                |
| `npm run format` / `npm run format:check` | Apply / check Oxfmt formatting. Book sources in `books/` are excluded.              |

The npm commands run Nx targets. To run one project, use `npx nx run engine:test` or `npx nx run reader:test`.
Every pull request and every push to `main` checks formatting, then runs lint (Oxlint and Stylelint), type-check, tests, the build, the accessibility checks and the pseudo-locale checks (see `.github/workflows/deploy.yml`). Pushes to `main` then deploy the reader to GitHub Pages.

CI follows the wintermuted [green builds standard](https://github.com/wintermuted/corpo/blob/main/docs/adr/0003-keep-pull-requests-and-default-branches-green.md). Its last job, `CI`, needs every other job and fails unless each one succeeded or was skipped, so it's the one check the default branch requires. Keep it running on every pull request: don't add a workflow-level `paths` filter, and add every new job to its `needs`.

The `build` and `pseudo-locales` jobs start Chromium, so they run in the `mcr.microsoft.com/playwright` image that matches the lockfile's Playwright version. It already has Chromium and its system libraries, so CI never installs them through apt, which has stalled on slow mirrors. Each job has a `timeout-minutes` and checks that its image has the lockfile's Chromium before using it. A pull request that updates Playwright in `package-lock.json` must update the image tag in `.github/workflows/deploy.yml` too; `tools/playwright-image.test.mjs` fails until they match.

The production build generates a manifest and a prompt-based Workbox service worker with
`vite-plugin-pwa`. Relative manifest URLs and worker scope support the GitHub Pages subpath
and other Vite base paths. Books live in the precached JS bundle; public portraits, icons
and credits are also precached. Navigation falls back to the cached app shell, preserving
`?debug` and hash-based book/seed links. The manifest splash uses the dark reading theme;
browser chrome follows the selected light/dark/sepia theme. The original geometric icon
source is `apps/reader/public/icons/book.svg` (CC0, see Credits). Audio under
`apps/reader/public/audio/` uses a cache-first runtime cache instead of precaching.

Service workers are disabled in Vite development. To check offline behavior, build and
use `npm run preview` on a separate port, wait for **Ready offline**, then disable the
network and reload a book link. Use a fresh browser profile when comparing builds;
previously registered production workers on the same origin can still control that origin.

## Accessibility

The reader aims for WCAG 2.2 Level AA, following the
[wintermuted accessibility standard](https://github.com/wintermuted/corpo/blob/main/accessibility/STANDARD.md).
Two automated checks enforce it, and CI runs both on every pull request.

**Lint.** `npm run lint` runs Oxlint with the standard's 27 jsx-a11y rules from
`.oxlintrc.a11y.json`. That file is a copy of the one in corpo: keep it identical and put
repo-specific options in `.oxlintrc.json`. There, `control-has-associated-label` looks four
levels deep, so a link card named by its heading passes.

The repo's `correctness` category also turns on other jsx-a11y rules. They aren't part of the
standard, which says to fix them or turn them off
([Adopting the standard](https://github.com/wintermuted/corpo/blob/main/accessibility/STANDARD.md#adopting-the-standard)):

- `prefer-tag-over-role` is off. It asks for a native element in place of each ARIA role, but
  most roles here are deliberate: screen readers announce `role="status"` more consistently than
  `<output>`, and no native element fits an emoji group (`role="img"`), a node in the SVG story
  map (`role="button"`) or the health bar (`role="progressbar"`). The Saves dialog should become
  a native `<dialog>`, which [#150](https://github.com/wintermuted/litrpg-cyoa/issues/150)
  tracks.
- `no-noninteractive-tabindex` also allows a labelled `role="region"`, so a scrollable area can
  take keyboard focus.
- A few lines turn off `no-noninteractive-tabindex` or `no-noninteractive-element-interactions`
  with a reason next to them: the focusable scrolling combat log, typing shortcuts on a group of
  buttons, and drop targets that also have a button.

None of these is an [exclusion](https://github.com/wintermuted/corpo/blob/main/accessibility/STANDARD.md#exclusions):
no standard rule or axe rule is turned off, and each pattern stays usable by keyboard and screen
reader.

**Pages.** `npm run test:a11y` builds the reader, serves the build with `vite preview` and runs
[axe](https://github.com/dequelabs/axe-core) through Playwright in Chromium, with the WCAG 2.0,
2.1 and 2.2 A and AA rules. Any violation fails. The reader has no accounts, so every screen is
public; the checks cover the library, Reading and Sound settings, a book's origin picker, story,
equipped gear and Saves dialog, a missing book, a campaign and its adventure, Battler, a practice
fight and its log, Delve and Daily Delve, the `?debug` Balance lab and enemy editor, and the credits
page. Kids'
Adventures is checked too: its shelf, a kids' book, and its spelling and counting puzzles. Each
screen is checked in the light, dark and sepia themes, with reduced motion on. Two keyboard checks
run too: the Saves dialog keeps focus while it's open, and the combat log closes when focus leaves
it, so it never covers the focused control. To run the checks locally:

```
npx playwright install chromium
npm run test:a11y
```

Each failure lists the axe rule, its impact and the selectors of the failing elements. Each screen
also checks that every text field, select and text area has a border with at least 3:1 contrast
against what's behind it (WCAG 1.4.11), which axe doesn't check. To add a screen, add it to
`SCREENS` in `apps/reader/e2e/screens.ts`; the pseudo-locale checks use the same list.

**Built in.** Kids' Adventures was designed for screen readers, keyboards, reduced motion and
contrast ([#99](https://github.com/wintermuted/litrpg-cyoa/issues/99)): its letter tiles and
number pad have labels, live feedback and typing shortcuts, and read-aloud reads the story on
request. The Motion reading setting follows the system's reduced-motion preference by default.
Reduced motion turns off animations, transitions, smooth scrolling and combat effects.

**Not covered.** Automated checks find only some barriers, and axe sees only the states the
tests open. They don't check keyboard-only use, focus order, screen reader output, 200% zoom,
320px reflow, the text size and line spacing settings, full motion, read-aloud, or other states
such as a fight in a story, dice rolls, level-ups, fight results and puzzle feedback. There is
no Storybook, so there are no component-level checks, and the checks run only in Chromium at a
desktop size. Check these by hand before a public release.

**Known gaps.**

- The Saves dialog is marked as modal, but opening it doesn't move focus into it, Tab can leave
  it, and closing it doesn't return focus to the Saves button
  ([#150](https://github.com/wintermuted/litrpg-cyoa/issues/150)).

## Internationalization

The reader is ready to be translated, following the
[wintermuted internationalization standard](https://github.com/wintermuted/corpo/blob/main/i18n/STANDARD.md).
It ships in English only: there are no other languages and no language picker yet.

**How text works.** The reader uses [i18next](https://www.i18next.com/) with react-i18next.
`apps/reader/src/i18n/config.ts` sets it up; the English catalog is
`apps/reader/src/i18n/locales/en.ts`, split by area into `locales/en/`. Components call
`useTranslation()` and `t('section.key')`, and the keys are typed, so a missing or misspelled key
fails the type check. Counts use `_one` and `_other` plurals, values go in as `{{name}}`
interpolation rather than string concatenation, and a sentence with markup uses `<Trans>`. Numbers,
dates, durations and lists go through `Intl` with the active language (`useFormatters()` in
`apps/reader/src/i18n/formatters.ts`). Layout uses logical CSS properties (`margin-inline-start`,
`inset-inline-end` and so on), so it mirrors in right-to-left languages without `[dir='rtl']`
rules: bars fill from the inline-start edge, and arrows flip.

The engine doesn't produce display text. Combat log lines, journal entries, save and skill
messages and errors are message keys with parameters (`EngineMessage` in
`packages/engine/src/messages.ts`), and the reader turns them into text with
`apps/reader/src/i18n/engineMessages.ts`. Engine keys live under `engine` in the catalog, and the
type check fails if the catalog is missing one. Saves from before this change keep their English
combat log lines, which show as they are.

**Stories stay English.** Books, campaigns, the bestiary and read-aloud are content, not interface,
and aren't translated. Passage text, choices, names of characters, enemies, items and skills, and
other text from `books/` and `campaigns/` render inside `lang="en" dir="ltr" translate="no"`, so a
screen reader pronounces them as English, they read left to right with their punctuation at the
end inside a right-to-left page, and browser translation leaves them alone in any interface
language. Mark them by spreading `CONTENT_ATTRIBUTES` from `apps/reader/src/ui/content.tsx` onto the
element, or with its `CONTENT` span for a `<content>` tag in a catalog entry.

**Language.** The reader picks a language from `?lng=` in the URL, then a saved choice under the
`litrpg-cyoa:language` localStorage key, then the browser's languages, and falls back to English.
Only `chooseLanguage()` saves a choice. `<html lang>` and `dir` follow the language shown.

**Page metadata.** The page title, description and link-preview tags, and the installed app's
name, short name and description, come from the catalog: `app.title.library`, `app.description`,
`app.name` and `app.shortName`. At build time, `localizedMetadata()` in
`apps/reader/src/build/localizedMetadata.ts` writes the tags into `index.html` in English and
writes a web manifest for every other language the build loads, `manifest.<language>.webmanifest`,
with that language's `lang` and `dir`. The build fails if a catalog has no text for one of the
keys. When the language changes, `syncPageMetadata()` in `config.ts` switches the tags and the
manifest link to it, so installing the app uses the language shown. The unit tests and the
pseudo-locale page check fail if any of them stays English in a pseudo-locale.

**Pseudo-locales.** Development, test and `--mode e2e` builds include two generated pseudo-locales;
production builds don't. `en-XA` accents and pads every string to show hard-coded and clipped text,
and `en-Arab` lays the page out right to left. Both format dates and numbers like Swiss English
with accented letters, such as `20.12.2026` and `1’234.5` (`installPseudoFormats()` in
`apps/reader/src/i18n/config.ts`), so a value formatted for US English stands out. To look at
them, run `npm run dev` and open
`http://localhost:5173/?lng=en-XA` or `?lng=en-Arab` (put `?lng=` before any `#/` route).

**Checks.** CI runs all of these:

- **Lint.** `npm run lint` includes `.oxlintrc.i18n.json`, which flags text written directly in JSX
  and in user-facing attributes such as `aria-label`, `title`, `alt` and `placeholder`. Its
  `wintermuted-i18n/active-locale` rule, from `tools/i18n-plugin.mjs`, flags dates and numbers
  formatted without the active locale: `toLocaleString()`, `toLocaleDateString()`,
  `toLocaleTimeString()` or an `Intl` constructor with no locale, `undefined` or `[]`, or with a
  hard-coded `en` or `en-US`. Pass `i18n.language`, or use `useFormatters()`. It checks the reader
  and the engine; tests and `e2e/` are exempt. It can't see a locale held in a variable.
- **CSS.** `npm run lint:css` checks every stylesheet with
  Stylelint and `.stylelintrc.i18n.json`. It flags physical properties, such as `left`,
  `margin-right` and `border-top-left-radius`, and physical values, such as `text-align: left`,
  `transform-origin: right` or a four-value `margin` whose left and right differ. Use the logical
  property or value instead, such as `inset-inline-start` or `text-align: start`. It doesn't check
  `style` props set from components, so review those.
- **Catalogs.** `apps/reader/src/i18n/catalogs.test.ts` checks that every language has the same
  keys and plurals as English, that interpolations match, and that every key used in `src/` exists.
- **Pages.** `npm run test:pseudo-locale` builds the reader with `--mode e2e` and opens every
  screen in `apps/reader/e2e/screens.ts` in both pseudo-locales. It fails on visible text, a
  document title or a user-facing attribute that isn't pseudo-localized, on a page that scrolls
  sideways, and on the wrong `<html lang>` or `dir`. It also fails on a date or number formatted
  for `en-US`, such as `12/20/2026` or `1,234.5`. Values interpolated into attributes and the
  title are marked, so user data there needs no exception. Story text is excluded by its
  `translate="no"` marking, and book names that appear inside interface text are listed in
  `apps/reader/e2e/bookContent.ts`.

`.oxlintrc.i18n.json`, `.stylelintrc.i18n.json`, `tools/i18n-plugin.mjs`,
`apps/reader/src/i18n/pseudo-locale.ts`, `apps/reader/src/i18n/catalog-check.ts` and
`apps/reader/e2e/pseudo-locale-page.ts` are copies from corpo. Keep them identical, and don't
format them: `.oxfmtrc.json` ignores them. Put repo-specific Stylelint settings in
`.stylelintrc.json`, but not `property-disallowed-list` or
`declaration-property-value-disallowed-list`, which would replace the shared rules. A rule
exception is one line, with a reason next to it and a link to an issue labelled `i18n`. Physical
CSS for layout that mustn't mirror needs no issue, only the reason:
`/* stylelint-disable-next-line property-disallowed-list -- <reason> */`.

**Adding a language.** Add a catalog that satisfies `Translation<typeof en>` under
`apps/reader/src/i18n/locales/`, add it to `resources` in `resources.ts`, and add a language
picker that calls `chooseLanguage()`. The catalog check then holds the new language to the same
keys, and the build writes its page metadata and web manifest.

**Not covered.**

- Link previews, search engines and anything else that reads the page without running it get the
  English title, description and web manifest. The site has one URL for every language, and the
  reader picks the language in the browser.
- The errors and warnings from the compiler, campaign, passage, catalog and cover code stay
  English, including the expression errors they quote. They're build output for authors running
  the build, shown in the terminal and Vite's dev overlay like Vite's own messages, and no page in
  the reader shows them. A test in `apps/reader/src/build/compileBooks.test.ts` checks that only
  the build runs the compilers. If a browser tool, such as the node-graph editor in
  [#75](https://github.com/wintermuted/litrpg-cyoa/issues/75), ever shows them, they should return
  message keys then. Expression errors and enemy definition problems, which the coverage panel and
  the enemy editor show, are already message keys (`expr.*` and `compile.*` in the engine
  catalog), so they're in the reader's language.
- The practice character in Battler and its items, the default player name and the rooms,
  choices and names Delve generates are content, like a book's text: they stay English in every
  language and are marked `lang="en"`.
- Read-aloud speaks the story and its own prompts in English in every language.
- Pseudo-locale checks cover only the states the tests open, in Chromium at a desktop size.

## Layout

| Path               | Contents                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/reader/`     | React reader and the Vite plugin that compiles `books/` into `virtual:books`.                                                                |
| `packages/engine/` | Framework-free TypeScript library for expressions, parsing, book compilation and game state. The reader imports it as `@litrpg-cyoa/engine`. |
| `books/`           | The books.                                                                                                                                   |

## Roadmap

See the [library roadmap](docs/ideas.md) for what shipped, what's next, and the issue for each
backlog idea.
