# 0001: Record architecture decisions

- Status: Accepted
- Date: 2026-12-21
- Supersedes: None
- Superseded by: None

## Context

Lit RPG Adventures has no Architecture Decision Records. Decisions that are
expensive to reverse, such as the split between the engine, the reader and the
authored books, and hosting the reader as a static site, are spread across
[`AGENTS.md`](../../AGENTS.md), the scoped rules in
[`.github/instructions/`](../../.github/instructions/), the
[`README.md`](../../README.md) and the commit history. Nothing records why
they were made or what a contributor should do before changing them.

The wintermuted projects share an ADR standard so that decisions are stored,
formatted and indexed the same way in every repository, and so that coding
agents know when to read or propose an ADR. This repository was created on
2026-12-13 and added to the rollout tracked in
[wintermuted/corpo#1](https://github.com/wintermuted/corpo/issues/1) on
2026-12-18.

## Decision

We will record significant architecture decisions as ADRs that follow the
[wintermuted ADR standard](https://github.com/wintermuted/corpo/blob/main/adr/STANDARD.md):

- ADRs live in `docs/adr/` and are named `NNNN-kebab-case-title.md`, with
  four-digit numbers that are never reused.
- Each ADR starts from the
  [shared template](https://github.com/wintermuted/corpo/blob/main/adr/template.md)
  and has `Status`, `Date`, `Supersedes` and `Superseded by` metadata,
  followed by `Context`, `Decision` and `Consequences` sections.
- [`docs/adr/README.md`](README.md) indexes every ADR with its title and
  status.
- Accepted ADRs are not rewritten. A change of direction is recorded in a new
  ADR that supersedes the old one.
- [`AGENTS.md`](../../AGENTS.md) carries the standard's shared instruction
  snippet, so agents read the relevant ADRs before architectural changes and
  propose an ADR when a change meets the standard's criteria.

## Consequences

- Changes that introduce a runtime, hosting, persistence, trust-boundary,
  module-boundary or significant dependency choice need an ADR in the same
  pull request.
- Two decisions already in force are backfilled in
  [0002](0002-separate-engine-reader-and-authored-content.md) and
  [0003](0003-host-a-static-reader-with-browser-only-player-data.md), dated
  when they were recorded rather than when they were implemented.
- The ADR section in `AGENTS.md` is part of an instruction file that
  [`evals/tasks.json`](../../evals/tasks.json) loads, so changing it affects
  agent eval comparisons. Keep it identical to the shared snippet.
- Changes to the standard itself are made in `wintermuted/corpo`, not in this
  repository.
