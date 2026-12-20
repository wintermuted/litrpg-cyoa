# Repository guide

- Use npm workspaces with Nx and Node.js 22. Install with `npm ci`; run focused tests with `npx nx run <project>:test -- <file-relative-to-project>`. The projects are `engine` (`packages/engine`) and `reader` (`apps/reader`).
- After any `npm install` or dependency change, run `npm run lockfile:normalize` before committing. Installs through a private registry mirror write its URLs into `package-lock.json`, and CI rejects lockfiles that resolve from other registries.
- Keep deterministic game rules, seeded randomness and saved game state in the engine. Keep browser storage, rendering and audio in the reader.
- For authored content, edit `books/` or `campaigns/`; use [the story format](docs/story-format.md) or [the campaign format](docs/campaign-format.md) rather than guessing syntax.
- Add focused regression coverage for behavior changes. CI runs lint, typecheck, formatting checks and the build; do not run those locally unless requested.

## Doc comments

This repository documents its TypeScript code with JSDoc comments, following the [wintermuted JSDoc standard](https://github.com/wintermuted/corpo/blob/main/jsdoc/STANDARD.md). When you add or change TypeScript code, write or update the doc comments for the declarations you add or change, in the same change.

- Document every module-level function, class, interface, type alias and enum, exported or not; every exported constant; and every non-private member of those classes, interfaces and object types. Functions include arrow functions assigned to constants.
- Comments are not required for tests, stories, config files, `.d.ts` files, generated code, private class members, nested functions, inline callbacks and inline object types. JavaScript files are out of scope.
- Use `/** */` comments with no `{type}` annotations. TypeScript already has the types.
- Start with a one-sentence summary that ends with a period. Use a verb phrase for functions, methods, hooks and components ("Returns ...", "Creates ...", "Shows ..."), and a noun phrase for classes, types, constants and properties ("The ..."). Start booleans with "Whether" and callbacks with "Called when". Don't start with the name, "This function" or "Helper".
- Say what the declaration is for and what the signature doesn't show: units, valid ranges, special values such as `undefined`, side effects and errors. Don't repeat the name or the type, describe the implementation, or mention tickets or history. When the summary says everything, stop there.
- Tags, in this order:
  - `@param name - Description.` when a parameter has something its name and type don't show. If you write one, write one for every parameter, in order. Don't write one for a destructured parameter.
  - `@returns Description.` when the summary doesn't say what is returned or misses cases. Never for `void` or React components.
  - ``@throws `ErrorClass` if condition.`` for each error the function throws itself.
  - `@example` only when the way to call it isn't obvious.
  - `@deprecated Use {@link Replacement} instead.` on anything callers should stop using.
  - Don't use `@type`, `@typedef`, `@property`, `@default`, `@template` or other tags that repeat what TypeScript knows.
- Overloads: comment each overload signature, not the implementation.
- React: comment the component with what the user sees or can do, and document every prop on its props type. Don't write `@param props` or `@returns` on a component.
- Existing comments: keep accurate ones, fix wrong or out-of-date ones, and remove `{type}` annotations.
- When the task is to add doc comments to existing code, change comments only: no code changes, renames or formatting changes. Mention any bugs you find in the pull request description instead of fixing them.
- Check the files you changed with `npx oxlint -c .oxlintrc.jsdoc.json -A all <path>`, or `npx eslint -c eslint.jsdoc.config.js <path>` in repositories that lint with ESLint, and add any missing comments it reports.

## Accessibility

This repo follows the wintermuted accessibility standard: WCAG 2.2 Level AA, described in `accessibility/STANDARD.md` in wintermuted/corpo.

- Keep the shared accessibility lint config (`.oxlintrc.a11y.json`, or `eslint.a11y.config.js` in ESLint repos) identical to the corpo copy. Put repo-specific component mappings and rule options in this repo's own lint config.
- Don't turn off a jsx-a11y rule, a Storybook a11y test or an axe rule to make CI pass. Fix the barrier, or scope the exclusion as narrowly as possible with a reason and a link to an issue labeled `accessibility`.
- Give every new page a Playwright axe check. Where this repo has Storybook, give every new component a story so the a11y addon tests it.
- Passing the automated checks doesn't prove a page is accessible. Before a public release, still check keyboard-only use, a screen reader, 200% zoom and 320px reflow, reduced motion, and contrast in every theme.
