# 0002: Separate the engine, reader and authored content

- Status: Accepted
- Date: 2026-12-21
- Supersedes: None
- Superseded by: None

## Context

This ADR backfills a decision that is already in force. It records the
structure as it stands; the reasons below are reconstructed where marked.

The first version of the site,
[5a16b84](https://github.com/wintermuted/litrpg-cyoa/commit/5a16b845a6654632b7a918307484936dc8975aef)
(2026-12-13), was one Vite app with the game rules in `src/engine/`, the React
UI in `src/ui/` and a build plugin that compiled Markdown and YAML books from
`books/` at build time. Later the same day,
[#5](https://github.com/wintermuted/litrpg-cyoa/pull/5) split it into Nx
projects and npm workspaces: the rules moved to `packages/engine` as
`@litrpg-cyoa/engine`, the UI moved to `apps/reader`, and authoring stayed in
`books/`. Campaigns, which chain books together, were added under
`campaigns/` in [#22](https://github.com/wintermuted/litrpg-cyoa/pull/22).

The boundary is written down as rules rather than reasons:

- [`AGENTS.md`](../../AGENTS.md) says to keep deterministic game rules,
  seeded randomness and saved game state in the engine; to keep browser
  storage, rendering and audio in the reader; and to edit authored content in
  `books/` or `campaigns/` using the [story format](../story-format.md) and
  [campaign format](../campaign-format.md).
- [`.github/instructions/engine.instructions.md`](../../.github/instructions/engine.instructions.md)
  says to keep rules independent of browser APIs and to route in-game
  randomness through the seeded RNG so that saves, Undo and seeded replays are
  reproducible.

The code follows those rules.
[`packages/engine/package.json`](../../packages/engine/package.json) depends
only on `yaml`, and [`packages/engine/src/index.ts`](../../packages/engine/src/index.ts)
exports parsing, book and campaign compilation, expressions, game state moves,
save validation, coverage checks and the seeded RNG.
[`apps/reader/package.json`](../../apps/reader/package.json) adds React,
i18next and the other UI dependencies. The reader's Vite plugin,
[`apps/reader/src/build/booksPlugin.ts`](../../apps/reader/src/build/booksPlugin.ts),
compiles `books/` and `campaigns/` with the engine into the `virtual:books`,
`virtual:campaigns` and `virtual:bestiary` modules, and fails the build on
validation errors. Since [#154](https://github.com/wintermuted/litrpg-cyoa/pull/154),
the engine reports messages as keys
([`packages/engine/src/messages.ts`](../../packages/engine/src/messages.ts))
that the reader translates. Battler and Delve build books in reader code at
run time instead of from authored files: for example,
[`apps/reader/src/ui/delve.ts`](../../apps/reader/src/ui/delve.ts) generates
a `BookDef` from a seed with the engine's seeded RNG (see [Delve](../delve.md)),
and [`apps/reader/src/ui/practiceBattle.ts`](../../apps/reader/src/ui/practiceBattle.ts)
builds practice fights. The engine runs them like any other book.

Neither 5a16b84 nor #5 records why the rules were kept apart from the UI or
why the engine became its own package. The following rationale is
reconstructed from the code and instructions above: the same compiler and
rules run in Node at build time and in tests, and in the browser at play time,
and keeping randomness and state transitions out of the UI is what lets a
seed, a save or an Undo snapshot reproduce a run.

## Decision

We will keep three parts separate:

- **Engine** (`packages/engine`, imported as `@litrpg-cyoa/engine`):
  framework-free TypeScript that parses and compiles the story and campaign
  formats, evaluates expressions, applies the game rules, owns seeded
  randomness and the saved game state, and validates saves. It does not use
  React or browser APIs, and it returns message keys instead of display text.
- **Reader** (`apps/reader`): the React app that renders the engine's state,
  stores saves and preferences in the browser, plays audio, translates text and
  compiles the authored content at build time through its Vite plugin.
- **Authored content** (`books/` and `campaigns/`): Markdown and YAML files in
  the documented story and campaign formats, compiled and validated when the
  site builds rather than loaded at run time.

## Alternatives considered

No alternatives are recorded. The only earlier layout is the single app in
5a16b84, with the engine and UI in one package, which #5 replaced.

## Consequences

- Engine rules and the book compiler are tested with Vitest without a
  browser, and `npm test` checks that every bundled book compiles.
- Authors change stories without changing code, and a broken link, unknown
  name or syntax error fails the build with the file and line.
- Engine changes to persisted state must keep older saves and Undo snapshots
  loading, as `engine.instructions.md` requires.
- The boundary is kept by convention, review and the instruction files, not
  by tooling. The engine's
  [`tsconfig.json`](../../packages/engine/tsconfig.json) includes the `DOM`
  library, and the reader's
  [`compileBooks.ts`](../../apps/reader/src/build/compileBooks.ts) imports
  engine source by relative path rather than through the package, because
  Vite externalizes bare package imports in its config.
- Authored content reaches players only through a rebuild and redeploy; the
  reader does not load book or campaign files at run time. The books that
  Battler and Delve build in code are not authored content, so this does not
  apply to them.
- Moving rules into the reader, giving the engine a UI or browser dependency,
  or loading authored content at run time needs a new ADR that supersedes this
  one.
