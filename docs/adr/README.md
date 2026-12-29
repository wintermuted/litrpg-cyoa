# Architecture Decision Records

These records capture significant architecture decisions for Lit RPG
Adventures. They follow the
[wintermuted ADR standard](https://github.com/wintermuted/corpo/blob/main/adr/STANDARD.md).
To add a decision, copy the
[ADR template](https://github.com/wintermuted/corpo/blob/main/adr/template.md)
to `docs/adr/NNNN-kebab-case-title.md` with the next unused number and add it
to this index.

The standard is kept in a private repository. In short: each ADR is a file
`docs/adr/NNNN-kebab-case-title.md`, numbered in order and never renumbered. It
starts with the title `# NNNN: Title` and the metadata `Status` (`Proposed`,
`Accepted`, `Superseded` or `Deprecated`), `Date`, `Supersedes`, `Superseded by`
and an optional `Status note`, followed by the sections Context, Decision,
Alternatives considered (optional) and Consequences. An accepted ADR isn't
rewritten: a new ADR supersedes it.

| ADR                                                                | Title                                                                       | Status     |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------- | ---------- |
| [0001](0001-record-architecture-decisions.md)                      | Record architecture decisions                                               | Accepted   |
| [0002](0002-separate-engine-reader-and-authored-content.md)        | Separate the engine, reader and authored content                            | Accepted   |
| [0003](0003-host-a-static-reader-with-browser-only-player-data.md) | Host a static reader with browser-only player data                          | Superseded |
| [0004](0004-host-the-static-reader-on-cloudflare-workers.md)       | Host the static reader on Cloudflare Workers, with browser-only player data | Accepted   |
