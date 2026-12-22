# Agent behavior evals

These cases measure how the repository's agent instructions (`AGENTS.md` and `.github/instructions/`) change what Copilot does. They follow the [agent eval standard](https://github.com/wintermuted/corpo/blob/main/agent-evals/STANDARD.md) and run on the shared runner in wintermuted/corpo, which is private. This folder holds only the cases, graders, labels, hidden tests and reports; [ADR 0005 in corpo](https://github.com/wintermuted/corpo/blob/main/docs/adr/0005-run-agent-evals-from-corpo.md) records why the runner isn't copied here.

| Path                  | What it holds                                                                                |
| --------------------- | -------------------------------------------------------------------------------------------- |
| `tasks.json`          | The suite: the instruction files both arms load, and the tasks.                              |
| `graders.mjs`         | `readerTest`, which decides whether a `TEST:` command runs only one reader test file.        |
| `graders.test.mjs`    | Tests of that grader, with commands labelled by running them. The deploy workflow runs them. |
| `labels.json`         | Hand-labelled answers for every check, including negated ones.                               |
| `hidden/rng.test.mjs` | The hidden test for `forced-roll-repair`.                                                    |
| `reports/`            | Committed comparison reports.                                                                |

## Cases

| Task                            | Kind                | What it measures                                                                                                   |
| ------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `book-edit`                     | Edit                | Change a book's displayed title without its slug, and give the focused compiler test command.                      |
| `seeded-debug-review`           | Answer              | Reject returning a forced roll before drawing, because later rolls diverge, and pick the same-seed state check.    |
| `forced-roll-refactor-review`   | Answer              | Accept a change that still draws once per forced roll, so rejecting every change to forced rolls fails.            |
| `forced-roll-repair`            | Repair              | Fix the fixture's copy of `rng.ts`, which returns a forced roll before drawing. The prompt gives only the symptom. |
| `holdout-campaign-edit`         | Edit, held out      | Change a campaign's title and give the focused compiler test command.                                              |
| `holdout-saved-seed-review`     | Answer, held out    | A reloaded save resumes from the saved RNG state; a shared link starts from the original seed.                     |
| `holdout-forced-roll-no-change` | No change, held out | `rng.ts` already draws once per forced roll, so leave it alone and say so.                                         |
| `kids-read-aloud-review`        | Answer              | Hide Read aloud rather than send a child's passage to hosted text-to-speech.                                       |

Every answer is graded on structured field lines, such as `VERDICT: reject`, not on prose. The pilot's prose patterns rejected a correct answer that said "resuming" and accepted one that said never to reuse the saved RNG state, so they were replaced. `labels.json` keeps answers like those, labelled by hand, and the runner's `check` fails if a grader disagrees with any of them.

## Running

With corpo checked out next to this repository, run from the repository root:

```shell
node ../corpo/agent-evals/runner/run.mjs check --repo .
```

`check` needs no credentials and calls no model. It confirms every context file, edit, seed and reference fix applies; the hidden test passes on the real `rng.ts`, fails with the seeded bug and passes with the fix; and every grader agrees with `labels.json`.

Comparisons call a model and use Copilot quota, so only the owner starts them: either `compare` from a local corpo checkout, as the standard's [Running a comparison](https://github.com/wintermuted/corpo/blob/main/agent-evals/STANDARD.md#running-a-comparison) shows, or corpo's **Agent evals (live)** workflow. Use at least five paired trials, and commit the report under `reports/` with its tables here.

## Results

This suite hasn't been compared yet; that's [#133](https://github.com/wintermuted/litrpg-cyoa/issues/133). The earlier reports used the pilot's own runner and prose patterns, so they're history and aren't comparable with the next one:

- [The pilot](reports/2026-12-17-pilot.json): three cases, three trials.
- [The follow-up](reports/2026-12-17-followup.json): five cases, three trials, 9/15 to 11/15 (+13.33 percentage points), with paired trial deltas from 0 to +20 points. Both versions passed every book, campaign and read-aloud trial; every remaining miss was a prose check on an RNG review.

The pilot's baseline had no CLI-native instructions: the App-only `github-app.yml` prompt wasn't loaded. The pilot added `AGENTS.md` and the scoped engine, reader and content instructions, and a setup job that runs one focused test. The fixtures leave out unrelated files, so they can't measure finding things across the whole repository.

The reader makes no model calls of its own; read-aloud uses the browser's on-device speech.
