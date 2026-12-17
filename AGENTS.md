# Repository guide

- Use npm workspaces with Nx and Node.js 22. Install with `npm ci`; run focused tests with `npx nx run <project>:test -- <file-relative-to-project>`. The projects are `engine` (`packages/engine`) and `reader` (`apps/reader`).
- Keep deterministic game rules, seeded randomness and saved game state in the engine. Keep browser storage, rendering and audio in the reader.
- For authored content, edit `books/` or `campaigns/`; use [the story format](docs/story-format.md) or [the campaign format](docs/campaign-format.md) rather than guessing syntax.
- Add focused regression coverage for behavior changes. CI runs lint, typecheck, formatting checks and the build; do not run those locally unless requested.
