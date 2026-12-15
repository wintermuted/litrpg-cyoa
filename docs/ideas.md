# Ideas

A backlog of ways to grow the library: new campaigns and books, new kinds of adventures, and
reader features. The first three are the current priorities and have a sketched design. The rest
are ideas worth keeping, roughly grouped, in no particular order.

Status: 💡 idea · 📐 designed · 🚧 in progress · ✅ shipped

## Priorities

### 1. A branching campaign 🚧

Built as *The Orrery Job* heist campaign on branch `wintermuted-branching-campaign` (not merged
yet).

**Why.** [The Gull Point Affair](../campaigns/gull-point/campaign.yaml) is a straight line: one
adventure unlocks the next. The campaign engine already supports several adventures available at
once (`start` as a list), adventures that close each other, `ending(id)` checks and chained
closures, but nothing in the library shows that off.

**Shape.** A short campaign of four small books:

- **Two or three "lead" adventures** available from the start. Each is about 2–4 passages and ends
  in two or three named endings.
- **A time pressure rule**: finishing one lead closes another (`closed: completed(a)`), so the
  player can follow only some of the leads before the finale. The choice of which leads to chase
  is the campaign's central decision.
- **One finale** that becomes `available` once enough leads are resolved, for example
  `completed(a) || completed(b)`. Its imports turn earlier outcomes into flags, items and NPC
  standing, so each route plays differently.

**Engine work.** None expected. Everything above uses existing campaign expressions. If a gap
appears (for example counting completed adventures), add a campaign function rather than a
special case.

**Acceptance.**

- New books under `books/`, with the leads and finale marked `campaignOnly: true` where they
  don't stand alone, plus a `campaigns/<slug>/campaign.yaml`.
- At least one lead is closed by another lead in every playthrough.
- The finale has at least one ending that depends on which leads were played.
- Coverage checks run the finale from every reachable combination of lead outcomes, following
  the pattern in [campaign-format.md#coverage](campaign-format.md#coverage).

### 2. Carried consequences on the campaign hub 🚧

Built on branch `wintermuted-campaign-consequences` (not merged yet).

**Why.** Campaign `state` drives everything that crosses between adventures, but the player never
sees it. The hub shows the shared stats and items and the ending reached in each adventure, but
not "Vell was exposed" or "Dagny trusts you". Making consequences visible is what makes decisions
feel like they matter.

**Shape.** An optional `consequences` list in `campaign.yaml`. Each entry is a line of text shown
on the hub while its condition holds:

```yaml
consequences:
  - { if: vell_status == "exposed", text: Vell's fraud is on the record. }
  - { if: vell_status == "bribed", text: Vell's silver is in your pocket. }
  - { if: dagny_trust >= 2, text: Dagny will speak for you. }
  - { if: dagny_trust < 0, text: Dagny won't forgive you. }
```

- Conditions use the existing [campaign expressions](campaign-format.md#campaign-expressions), and
  the text supports `{{interpolation}}` of campaign state.
- The hub shows matching lines in a **Consequences** section next to the character. It's hidden
  when nothing matches.
- The compiler validates conditions against the campaign's state keys and adventure ids, the same
  as `available` and `closed`.
- Each "The story so far" checkpoint can show which consequences changed in that adventure.
  That's a stretch goal.

**Acceptance.**

- Engine: parse, validate and evaluate `consequences`, with unit tests for valid and invalid
  entries.
- Reader: hub section with tests, and Gull Point updated with consequences for its existing state.
- [campaign-format.md](campaign-format.md) documents the new block.

### 3. Procedural dungeon runs 🚧

Built on branch `wintermuted-delve-mode` (not merged yet). See `docs/delve.md` on that branch.

**Why.** Books are hand-written and finite. A seeded, roguelite-style run gives endless replay
using parts that already exist: stock enemies in [books/bestiary.yaml](../books/bestiary.yaml),
`scaleEnemy`, the seeded RNG, and the Gauntlet's carried health, items and rewards.

**Shape.** A new **Delve** mode, reached from the Battler page (or its own nav entry), at
`#/delve?seed=<n>`:

- A run is a sequence of **floors**. Each floor offers 2–3 **rooms** to choose from: a fight, a
  treasure room, a rest site, a merchant, or a small event (a skill check with a risk and a
  reward).
- Rooms and enemies are picked by the seeded RNG, so a seed always produces the same dungeon. A
  shareable seed lets players compare runs, and it lays the groundwork for a daily challenge.
- Enemy level climbs with depth. A boss guards the last floor.
- Health, items and gold carry through the run. Defeat ends the run, and the run summary records
  depth reached, enemies defeated and gold found.
- Records live beside the existing Battler records, separate from book saves.

**Build approach.** Generate a `BookDef` per floor (or per run) so the existing reader engine
handles passages, checks, combat and shops, the same way the Gauntlet builds a practice book for
each fight. Keep room templates as data so new room types are easy to add.

**Acceptance.**

- Generator is deterministic per seed, covered by engine or reader unit tests.
- Every generated run is finishable: coverage or simulation confirms each floor has a path
  forward.
- A run can be resumed after a reload.
- README and docs describe the mode.

## Backlog

### Campaigns

- 💡 **Campaign codex**: a hub page collecting lore, NPCs met and endings reached in each
  adventure, built from the journal and `ending(id)`.
- 💡 **New Game+ / legacy runs**: after finishing a campaign, replay with a small carried perk or a
  codex unlock.
- 💡 **Shared campaign resources**: a pool (supplies, days, reputation) that each adventure
  spends, creating trade-offs between side adventures.
- 💡 **Campaign graph view**: draw adventures and their `available`/`closed` rules for authors.

### Books and content

- 💡 **A Sunken Vault sequel or prequel**, turning the only standalone book into a dungeon
  campaign.
- 💡 **Genre spread**: heist (checks, inventory, timing), survival (clock, statuses), political
  intrigue (NPC standing), monster hunt (elements, bestiary).
- 💡 **A bigger shared bestiary**: regional families, elite and boss variants, and lore entries
  unlocked by defeating them.

### New adventure types

- 💡 **Daily challenge**: one shared seed per day for the Gauntlet or a Delve, with a local record
  of best results. Builds on priority 3.
- 💡 **Hub-and-spoke towns**: a town map whose locations open over time through the clock and NPC
  standing, instead of linear chapters.
- 💡 **Vignettes**: five-minute adventures of one or two passages, good for trying new mechanics.

### Battler and combat

- 💡 **Gauntlet variants**: themed runs (only undead, fire immune), modifiers (no potions, double
  damage) and escalating danger levels.
- 💡 **Companions**: NPCs with high standing join fights and grant a skill.
- 💡 **Unlockable origins**: Battler milestones unlock origins usable in books.

### Library and reader

- 💡 **Endings gallery**: the reader already lists discovered endings for each book. Add
  silhouettes or authored hints for undiscovered ones, and a library-wide view.
- 💡 **Shelves and filters**: genre, length, difficulty, campaign vs standalone, in progress.
- 💡 **Story map reveal after completion**: show unexplored branches greyed out to encourage
  replays.
- 💡 **Share a run**: export the run journal as a readable story transcript.

### Authoring

- 💡 **New book scaffold**: a command that creates `book.yaml` and a first passage.
- 💡 **Live preview**: recompile and refresh the reader as a book file is saved.
- 💡 **Visual node-graph editor** that reads and writes the same file format.
