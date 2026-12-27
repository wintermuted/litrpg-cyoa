# Campaign format

A campaign strings several books together. One character plays through the adventures in
order, and decisions made in one adventure can change, unlock or permanently close later ones.
Each book stays a normal standalone book; the campaign file owns everything that crosses
between them.

Campaigns live in `campaigns/<slug>/campaign.yaml`. The slug is the folder name. See
[campaigns/gull-point](../campaigns/gull-point/campaign.yaml) for a complete example built from
[The Light at Gull Point](../books/gull-point-light) and its sequel
[The Inquest at Gull Point](../books/gull-point-inquest).

## campaign.yaml

```yaml
title: The Gull Point Affair # required
author: wintermuted
description: Shown on the library card and campaign hub.
catalog: { genres: [mystery], length: medium, difficulty: challenging }
cover: { artwork: moonrise, emoji: '⚓', color: '#33415c' }
start: light # adventure id, or a list of ids available from the beginning
player:
  name: Ilse Marrow # optional; defaults to the first start book's player name

character: # values carried from one adventure to the next
  stats: [wits, favors]
  items: [loupe, ledger_page]

state: # campaign variables: true/false, numbers or text
  vell_status: unknown
  dagny_trust: 0

adventures:
  light:
    book: gull-point-light # a folder under books/
    exports:
      vell_status:
        - { if: visited(bargain), value: bribed }
        - { if: visited(justice), value: exposed }
        - { value: unproven }
      dagny_trust: npc.dagny
  inquest:
    book: gull-point-inquest
    available: completed(light)
    closed: vell_status == "bribed"
    lockedText: Finish The Light at Gull Point first.
    closedText: Vell's silver bought the tribunal's silence before it ever sat.
    hidden: false # true hides the adventure while it is locked or closed
    imports:
      vell_status: vell_status
      npc.dagny: dagny_trust

consequences: # optional lines shown on the campaign hub while their condition holds
  - { if: vell_status == "exposed", text: Vell's fraud is on the record. }
  - { if: dagny_trust >= 3, text: Dagny Rusk will speak for you. }
  - { if: dagny_trust < 0, text: Dagny Rusk won't forgive you. }
```

Adventure ids and state keys use letters, digits and `_`. A state key can't be named like dice,
such as `d20`, because expressions read that as a roll.

The optional `catalog` mapping uses the same `genres`, `length`, and `difficulty` fields and
values as [book catalog metadata](story-format.md#bookyaml). Describe a typical campaign
playthrough as a whole; tags are not inherited from the component books. Catalog edits do not
affect save compatibility.

Campaigns use the same [paperback cover metadata](story-format.md#paperback-covers) as books.

## Adventure status

Every adventure has one status, recomputed after each finished adventure:

| Status      | Meaning                                                                           |
| ----------- | --------------------------------------------------------------------------------- |
| `locked`    | Not yet available. The hub shows `lockedText` if set.                             |
| `available` | Can be played. Adventures listed in `start` begin available.                      |
| `completed` | Played to a named ending. Sticky.                                                 |
| `closed`    | Permanently unavailable because `closed` became true. Sticky; shows `closedText`. |

`closed` is checked before `available`, so an adventure that is both becomes closed. Statuses
only change when an adventure ends, so the adventure being played can't close under the player,
and completed adventures never become closed. Conditions may refer to other adventures'
statuses, so one closure can chain into another; statuses are recomputed until they settle. The
campaign is finished when no adventure is available.

## Campaign expressions

`available`, `closed`, export values, import sources and consequence conditions use the normal
[expression syntax](story-format.md#expressions), with these differences:

- Names refer to campaign `state` keys, plus `player.name` and `player.origin`.
- `completed(id)` and `closed(id)` test an adventure's status.
- `ending(id)` returns the ending passage id a completed adventure reached, or `''`.
- `min`, `max` and `abs` are available. Dice, `visited`, `has` and `count` are not.

## Exports

When an adventure ends, each export updates one campaign `state` key from the book's final
state. An export is either a single expression or a list of rules; the first rule whose `if`
is true wins. A rule gives a literal `value` or an `expr`. If no rule matches, the state key keeps
its previous value.

Export expressions are evaluated in the **book's** namespace: its stats, items, flags,
`npc.<id>` standing, `visited(passage)`, `has(item)` and so on. Use `visited(<ending>)` to
branch on which ending was reached.

## Imports

When an adventure starts, each import sets a value in that book's starting state. The target is
a stat, an item (count), a flag declared in the book's `flags`, or `npc.<id>`. The source is a
campaign expression or a literal. Imports are applied after the shared character, before the
first passage's effects run.

Books should give imported flags sensible defaults so the book still plays on its own.

## Consequences

Campaign `state` drives what crosses between adventures, but players never see it directly.
`consequences` turns it into lines of text on the campaign hub. Each entry has a `text` and an
optional `if` campaign expression; the hub's **Consequences** section, next to the character,
lists every line whose `if` is true (or that has no `if`), in file order. The section is hidden
when no line matches.

```yaml
consequences:
  - { if: vell_status == "bribed", text: Vell's silver is in your pocket. }
  - if: vell_status == "wrongly_named"
    text: "{{wrongly_accused}} paid for Vell's crime on your word."
```

`text` may interpolate campaign expressions with `{{...}}`, the same as passage text. Quote any
text that starts with `{{` so YAML doesn't read it as a mapping. Each **The story so far** entry
also lists the consequences that became visible or changed text after that adventure.

Consequences are display-only: changing them doesn't affect play or mark existing saves as
outdated.

## Shared character

The player's name, origin and the stats and items listed under `character` carry from one
adventure to the next. Everything else (other stats, flags, NPC standing, the clock) starts
fresh from each book's defaults unless it is imported.

- Every listed stat and item must exist in every adventure book.
- The equipped item carries over when it is one of the shared items.
- XP, level and unspent points carry over only when every book declares identical leveling; the
  compiler warns otherwise.
- The origin picker offers only origins declared by every adventure book. The starting character
  comes from the first `start` adventure's defaults and the chosen origin.

## Campaign-only books

Set `campaignOnly: true` in a sequel's `book.yaml` to keep it out of the library's book list. It is
still a valid book that compiles and validates on its own, but it is reachable only through a
campaign, where its imports supply the state it expects.

## Checkpoints and saves

Campaign progress lives in its own browser autosave, separate from book saves. Progress changes
only when an adventure ends: the result is committed, and a checkpoint of the progress from
before that adventure is recorded. The hub's **The story so far** list can rewind to any
checkpoint, discarding everything after it.

The hub's **Campaign codex** groups earned entries by completed adventure. On completion it
records the ending reached, discoveries and decisions visible in that adventure's journal, and
NPCs known from the book's starting standing or a passage effect. Importing standing alone
doesn't count as meeting an NPC. Unfinished and abandoned adventures don't add entries, and
rewinding discards the recap for each rewound adventure. No campaign authoring keys are needed.
Older saves still show previously reached endings; their finished adventures didn't retain
journal or encounter details, so those entries can only be earned by replaying the adventure.

While an adventure is in progress, it autosaves with normal undo. Leaving it returns to the hub
without losing the run. Restart, save slots and run identity controls are hidden in campaign mode
so the character can't be swapped mid-campaign.

If the campaign file changes, saved progress still loads: unknown adventures and state keys are
dropped, new ones get their defaults, statuses are recomputed and the hub shows a notice. An
in-progress adventure that can no longer be restored is dropped with a notice; committed progress
is kept.

## Validation

The compiler rejects unknown keys, unknown books, unknown adventure ids in `completed`,
`closed` and `ending`, unknown state keys, import targets that don't exist in the destination
book and shared stats or items missing from any book. Consequence conditions and
interpolations are checked like `available` and `closed`. Export expressions are checked against
the source book's stats, items, flags, NPCs and passages.

## Coverage

A campaign-only book's defaults usually don't represent how a campaign reaches it, so check its
coverage from real starting states instead:
`checkCoverage(book, { starts: [state1, state2] })`, where each start is a `GameState` built
with `newGame` and the campaign's import hook. The bundled tests build starts from played-through
routes of the previous adventure, so the sequel is checked against every outcome it can inherit.
