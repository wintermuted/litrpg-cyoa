# Agent behavior evals

This pilot measures Copilot CLI behavior on fixed tasks: a book edit with an exact diff check,
and two review tasks with deterministic text rubrics. A trial passes only if every check passes.
There is no model grader, no dependency install, and no execution of code written by the agent.

## Run a comparison

Use Node.js 26 (the line in `.nvmrc`), Git, and an up-to-date `copilot` CLI with non-interactive folder trust. Set
`EVAL_COPILOT_TOKEN` in the environment from a secret authorized for **Copilot**. It is required
explicitly; the runner does not use ambient Git/CLI credentials. In wintermuted repos use the
designated Copilot account, not the repository owner's GitHub credentials.

```shell
node evals/run.mjs --code <fixed-code-commit> --baseline <old-instructions-commit> --candidate <new-instructions-commit> --model claude-haiku-5.5 --trials 3 --output comparison.json
```

Each task and arm sees the same selected source files from `--code`, the same prompt and the same
tools. Only the instruction files listed in `tasks.json` come from the arm's ref. Each attempt starts
in a fresh temporary Git fixture with a fresh CLI home. The runner disables built-in MCP, limits
available tools to file inspection and the designated edit, and does not send Git credentials to the
CLI. Use trusted refs and fixtures: this is benchmark isolation, not an OS security sandbox.

The report records commits, the model and CLI version, suite and runner hashes, per-check outcomes,
pass rates, percentage-point deltas by task and trial, and the range of paired trial deltas.
It does not retain agent transcripts. An infrastructure error aborts the comparison instead of
counting as a task failure. Use a new output path each time.
The [committed pilot report](pilot-report.json) records the first baseline and candidate.
Check out the suite and runner from the report's candidate commit to reproduce the original run.
When changing rubrics or adding cases, score both instruction versions with the new suite rather
than comparing the new percentage to the old report. Cases prefixed `holdout-` probe transfer to
related tasks; read their results separately, and do not tune rules against those cases.

## Follow-up results

The [five-case comparison](followup-report.json) scored both instruction versions on the same
revised suite: **9/15 to 11/15 (+13.33 percentage points)**, with paired trial deltas from 0 to
+20 points. Each version passed all book, campaign and read-aloud trials. The newer instructions
gained one pass on each RNG review. Across the two held-out cases, passes went from 3/6 to 4/6.
These scores are not directly comparable to the three-case pilot.

All remaining candidate misses were text checks in RNG reviews. A manual probe found that the
save/resume rubric can reject a correct answer using “resuming” while accepting an answer that says
never to reuse the saved RNG state. This demonstrates grader error, not what the live answers said.
Keep this run intact; calibrate a replacement rubric against labeled examples (including
negations) before drawing conclusions from a fresh comparison.

The pilot baseline has no CLI-native repo instructions. The old App-only `github-app.yml` prompt,
cloud setup workflow, and App scripts are not loaded or measured by this CLI benchmark. The
fixtures intentionally omit unrelated files and cannot measure full-repo navigation or deployments.
The text rubrics can miss equivalent wording or give credit for an incorrect claim containing the
expected terms. Treat small-sample deltas as observations, not proof of improvement.

## CI and rollout

```shell
node --test evals/run.test.mjs
```

Normal PR CI runs the credential-free harness tests. Run live comparisons manually or in a trusted
workflow with an explicitly approved credential, never on untrusted PRs or as a noisy merge gate.
Keep the model, CLI version, code ref, and suite fixed when comparing instruction revisions. Add
new tasks in a versioned suite and establish a new baseline before interpreting longitudinal deltas.

For the next expansion, prioritize a scoped code repair checked by an independent test: for example,
fix a seeded save/Undo regression while preserving older saves. Keep the hidden assertion outside the
agent fixture, and run generated code only in an isolated, credential-free grader. For explanation
tasks, sample failed and passed answers with a human reviewer to estimate rubric errors before
relying on a score change. Keep future diagnostic answer captures opt-in and limited to sanitized
fixtures. Add a no-change case so the suite also rewards declining unnecessary edits.

To adopt this in another repo, copy the harness, select its native instruction files, and replace
the fixture set with representative edits and reviews against known invariants. Hold some cases
back when refining instructions. Commit a report with the baseline and candidate together; review
per-task changes and noise before rolling out.

This static reader has no app-owned LLM calls; its read-aloud uses browser speech synthesis, not a
hosted model. For other projects that call models, keep a separate app suite (for example
`evals/app/`) with versioned sanitized golden input/output pairs, graders for output schema and
domain criteria, and a pinned model/prompt/config. Run deterministic grader tests in ordinary CI
and live calls in a trusted job. Never include production prompts or personal data in fixtures.

## Instruction audit

Before the pilot, `.github/github-app.yml` held the only tracked project guidance; there were no
portable or path-scoped instructions, skills, agent profiles, or cloud setup steps. The pilot added
`AGENTS.md` for shared guidance, scoped rules for engine/reader/content, and a cloud setup job that
restores dependencies and runs one focused test. It retained the App's existing scripts and moved
shared guidance out of its settings. Review and accept the updated App configuration when prompted.
No separate repo-wide `copilot-instructions.md`, skills, or custom agents were added: avoid
duplicating guidance and introduce an opt-in workflow/profile only when there is a repeatable need.

References: [Copilot CLI instructions](https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/add-custom-instructions),
[App repository configuration](https://docs.github.com/copilot/reference/github-copilot-app-reference/repository-configuration),
and [cloud development environment setup](https://docs.github.com/en/copilot/how-tos/copilot-on-github/customize-copilot/customize-cloud-agent/customize-the-agent-environment).
