# Library roadmap

Ideas for new campaigns, books, adventure types, and reader features. The issue links track
open work; the pull request links record what has shipped.

## Next up

1. [Playtest the merged campaign and Delve features](https://github.com/wintermuted/litrpg-cyoa/issues/54):
   check alternate Orrery Job routes, Delve's mid-fight resume, and Gull Point's consequence rewind
   on the deployed site.
2. [Add a Continue playing shelf](https://github.com/wintermuted/litrpg-cyoa/issues/55):
   give active book, campaign, and Delve saves one place to resume from the Library.

## Shipped

| Feature                                                                         | What shipped                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [The Orrery Job](https://github.com/wintermuted/litrpg-cyoa/pull/51)            | A four-book branching heist. Three leads compete for time, and their outcomes determine which routes open at the gala.                                                                                                    |
| [Campaign consequences](https://github.com/wintermuted/litrpg-cyoa/pull/53)     | Authored consequences appear on the hub and in checkpoint history. Gull Point uses them to show what happened to Vell and where the player stands with Dagny. See the [campaign format](campaign-format.md#consequences). |
| [Delve](https://github.com/wintermuted/litrpg-cyoa/pull/52)                     | Five-floor seeded dungeon runs with branching rooms, a final guardian, and browser-local saves and records. See the [Delve guide](delve.md).                                                                              |
| [Daily Delve](https://github.com/wintermuted/litrpg-cyoa/pull/114)              | A shared Delve seed each UTC day, with a separate browser-local save and personal best. See the [Delve guide](delve.md#daily-delve).                                                                                      |
| [The Tidewardens' Chalice](https://github.com/wintermuted/litrpg-cyoa/pull/117) | A two-adventure dungeon campaign where choices in the Sunken Vault shape how its sequel begins.                                                                                                                           |

## Backlog

### Campaigns

- [Campaign codex](https://github.com/wintermuted/litrpg-cyoa/issues/56): collect earned lore, NPCs
  met, and endings reached across adventures.
- [New Game+ / legacy runs](https://github.com/wintermuted/litrpg-cyoa/issues/57): replay a completed
  campaign with a small perk or codex unlock.
- [Shared campaign resources](https://github.com/wintermuted/litrpg-cyoa/issues/58): spend supplies,
  time, or reputation on competing adventures.
- [Campaign graph view](https://github.com/wintermuted/litrpg-cyoa/issues/59): visualize the
  conditions that unlock or close adventures.

### Books and content

- [More adventure genres](https://github.com/wintermuted/litrpg-cyoa/issues/61): use the clock for
  survival, NPC standing for political intrigue, or elements and the bestiary for a monster hunt.
- [A larger shared bestiary](https://github.com/wintermuted/litrpg-cyoa/issues/62): add regional
  enemy families, elite and boss variants, and discoverable lore.

### New adventure types

- [Hub-and-spoke towns](https://github.com/wintermuted/litrpg-cyoa/issues/64): revisit locations as
  time and relationships change what's available.
- [Vignettes](https://github.com/wintermuted/litrpg-cyoa/issues/65): tell a five-minute story or
  showcase one mechanic in a passage or two.

### Battler and combat

- [Gauntlet variants](https://github.com/wintermuted/litrpg-cyoa/issues/66): try themed opposition
  and modifiers such as no potions.
- [Companions](https://github.com/wintermuted/litrpg-cyoa/issues/67): let an allied NPC grant a
  combat skill when their standing is high enough.
- [Unlockable origins](https://github.com/wintermuted/litrpg-cyoa/issues/68): earn optional book
  origins through Battler milestones.

### Library and reader

- [Endings gallery](https://github.com/wintermuted/litrpg-cyoa/issues/69): build on the existing
  discovery tracker with a Library-wide view that hides undiscovered endings.
- [Shelves and filters](https://github.com/wintermuted/litrpg-cyoa/issues/70): browse by genre,
  length, difficulty, and adventure type.
- [Post-completion story map](https://github.com/wintermuted/litrpg-cyoa/issues/71): reveal that
  unexplored paths exist without spoiling their endings.
- [Share a run](https://github.com/wintermuted/litrpg-cyoa/issues/72): export the run journal as a
  readable transcript.

### Authoring

- [New-book scaffold](https://github.com/wintermuted/litrpg-cyoa/issues/73): generate a valid
  `book.yaml` and opening passage.
- [Live preview](https://github.com/wintermuted/litrpg-cyoa/issues/74): make story edits and
  compilation errors visible in the reader as authors save.
- [Visual node-graph editor](https://github.com/wintermuted/litrpg-cyoa/issues/75): edit passages
  and links while preserving the existing story file format.
