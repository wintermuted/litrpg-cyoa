# Story format

Each book is a folder under `books/`. The folder name is the book's URL slug, so it must use lowercase letters, digits and dashes.

```
books/
  sunken-vault/
    book.yaml        # settings, stats, items, flags, triggers
    01-chapel.md     # passages (any number of .md files, read in name order)
    02-undercroft.md
```

The site validates every book when it builds. Broken links, unknown stats or items, unreachable passages and syntax errors fail the build and show the file and line. While you run `npm run dev`, saving a file reloads the page and shows any errors in an overlay.

## book.yaml

Set the optional `audience` field to `kids` to put a standalone book on the Kids'
Adventures bookshelf (`#/kids`) instead of the main library. Omit it or use `general` for the main
library. For kids books, keep passages short and choices easy to read; the reader
shows each passage in full without a typing animation.

```yaml
title: The Sunken Vault # required
author: wintermuted
description: Shown on the library card.
catalog: { genres: [fantasy, dungeon-crawl], length: short, difficulty: easy }
cover: { artwork: desolation, emoji: '🗝️', color: '#2f3b5c' }
start: chapel # required: the first passage id
player:
  name: Wren # available as {{player.name}}
  portrait: portraits/sunken-vault/buch-desert-wanderer.webp # optional

stats: # numbers shown on the character sheet
  hp: { name: Health, default: 10, min: 0, max: 10 }
  luck: 3 # shorthand for { default: 3 }
  secret_score: { default: 0, hidden: true }

items: # the item catalog
  gold: Gold coins # shorthand for { name: Gold coins }
  lockpick: { name: Lockpick, description: Shown as a tooltip. }

inventory: { gold: 5 } # what the player starts with

flags: # story variables: true/false, numbers or text
  met_guard: false

triggers: # checked after every passage
  - if: hp <= 0
    goto: death
```

Stats, items and flags share one namespace, so an id can only be used once. Ids use letters, digits and `_`. Stats are clamped to their `min` and `max`.

Set `campaignOnly: true` to hide a book from the library's book list so it can be reached
only through a [campaign](campaign-format.md), for example a sequel that imports earlier
decisions.

`catalog` is optional metadata for browsing the main Library. Each field is optional:

- `genres`: a list of unique lowercase tags (letters and digits, with hyphens between words).
  Reuse existing tags when they fit.
- `length`: `short`, `medium`, or `long`. Estimate a typical playthrough, not the size of all branches.
- `difficulty`: `easy`, `standard`, or `challenging`. This describes the expected challenge; it
  does not change gameplay.

Entries without a field still appear unless that field is filtered. Catalog edits do not affect
save compatibility, and the Kids' Adventures shelf does not use these filters.

### Paperback covers

Set `cover.artwork` to a lowercase, hyphen-separated ID from the
[cover artwork catalog](cover-artwork.md). The reader typesets the title and author over a
paperback design with the named bitmap, using `cover.color` as the jacket color. Without
artwork, the reader displays the existing color and emoji badge. Artwork edits do not affect
save compatibility.

To add artwork, place a WebP bitmap named `<id>.webp` under `apps/reader/public/covers/` and
record the creator, source, license, and modifications in the catalog. Use only human-made
public-domain or openly licensed artwork that permits redistribution and adaptation; do not
hotlink the source.

The optional `portrait` on the player or an enemy points to an image under `apps/reader/public/`.
Use a relative AVIF, JPEG, PNG or WebP path. The reader shows the player portrait on the character
sheet and the enemy portrait during combat.

## Passages

A passage starts with a `## passage_id` heading and runs until the next one. Everything else is ordinary Markdown. A `# Title` line or HTML comment before the first passage is ignored, so you can label files.

```markdown
## chapel

Rain hammers the broken roof. You have {{gold}} gold.

[[Approach the guard -> guard]]
```

A passage with no choices, checks, combat, shop or learning interaction is an **ending**. The reader shows "The End" with a "Play again" button, or an authored title if you list the passage in `book.yaml`:

```yaml
endings:
  escape: Vaultbreaker
  death: Taken by the Tide
```

Named endings cannot contain choices, checks, combat, shops or learning interactions, even in conditional branches. The reader
remembers discovered endings for each book in browser storage, separately from saves. Restarting
or undoing a move doesn't erase a discovery. Undiscovered titles stay hidden.

## Character origins

Optional `origins` let readers choose a background before a fresh run. The `stats` and `inventory`
mappings replace the specified starting values and counts; anything not listed keeps its book
default. Stat values must respect the defined bounds. To hide a route behind an origin, compare
the read-only `player.origin` to its ID. Runs with no origin, including older saves, return `""`.

```yaml
origins:
  smuggler:
    name: Smuggler
    description: You know the chapel's old contraband route.
    stats: { dex: 4 }
    inventory: { lockpick: 1 }
```

```markdown
[[Take the smugglers' chute -> landing | if: player.origin == "smuggler"]]
```

## Gear

An item with `equip` can be worn in the reader's inventory. One item can be equipped at a time,
and gear can only be changed outside of combat.

```yaml
items:
  gauntlet:
    name: Iron gauntlet
    equip: { str: 2, dex: -2 }
```

Use signed, nonzero whole numbers for existing stats other than `hp`. Modifiers affect effective
values used by checks, choices and combat, even beyond a stat's base bounds. Level-ups and stat
effects still change the base value. Equipping refreshes choices without replaying passage effects
or text. Losing the last copy of equipped gear removes it automatically. Gear can also set an
`element` for the player's attacks; see [Elemental damage](#elemental-damage).

## Shops and trading

Declare `merchants` in `book.yaml`. Currency is any item in the book's catalog, not a stat.
Each merchant lists items they sell, with fixed prices in that currency:

```yaml
merchants:
  salvage:
    name: Nessa's salvage
    currency: gold
    inventory:
      potion: { price: 2, buyBack: 1, stock: 2 }
      gauntlet: { price: 4, buyBack: 2, stock: 1 }
      torch: 1 # price only; unlimited stock and no buy-back
```

Open the shop in a passage with `{shop: salvage}`. Add a normal choice so the player can leave:

```markdown
## merchant

"Coins only," says Nessa.
{shop: salvage}
[[Return to the chapel -> chapel]]
```

One shop directive is allowed per passage, including conditional branches. It can appear inside
an `{if}` block, but cannot share a passage with combat. Merchant ids and inventory references
are validated; a merchant cannot trade its own currency.

`price` is required. `price`, optional `buyBack` and optional `stock` must be non-negative safe
whole numbers. A bare number is shorthand for `{ price: N }`. Without `stock`, supply is unlimited;
`stock: 0` starts sold out. Without `buyBack`, the merchant does not buy that item. Buy-back cannot
exceed the purchase price, preventing profitable buy/sell loops.

Each buy or sell exchanges one item. Buying needs enough currency and stock; selling needs an
owned item and a buy-back price. Selling equipped gear unequips it, even if another copy remains.
Sales replenish finite stock (which can exceed its starting amount); unlimited stock stays
unlimited. Stock is independent for each merchant and persists across passage visits and saves.

Trades are undoable and autosaved. They refresh conditional shop availability and choices using
the updated inventory, without replaying passage effects or text, or consuming/rerolling dice.
Already rendered prose stays unchanged until the next visit. Global triggers still run on passage
entry, not on trades. Old saves without shop stock remain loadable and use starting stock.
Editing a book's YAML changes its content hash, so existing saves show the "book was updated"
notice. The bounded coverage checker explores legal buys and sells as well as equipment changes,
so shop-reachable items can unlock choices and endings.

## NPC standing

Declare people in `book.yaml` using an `npcs` mapping:

```yaml
npcs:
  dagny:
    name: Dagny Rusk
    # Optional: starts known to the player. Omit to introduce her in a passage.
    standing: 0
    thresholds: { hostile: -3, wary: -1, neutral: 0, friendly: 3, trusted: 5 }
```

NPC ids use letters, digits and `_` and are always referenced as `npc.<id>`, separately
from stats, items and flags. `name` is required. Starting standing defaults to zero for
expressions; omitting it keeps the NPC out of the character sheet and journal until the
first `{set: npc.id = ...}` effect. Merely testing or displaying a value does not reveal them.

Standing and threshold minima must be signed safe whole numbers. Optional `thresholds`
map identifier labels to distinct minima. The highest reached minimum supplies the current
label; values below every minimum keep the lowest label. Without thresholds the defaults
are `hostile: -10`, `wary: -1`, `neutral: 0`, `friendly: 3`, `trusted: 6`. Custom thresholds
replace those defaults and must contain at least one entry. Labels are descriptive, not
expression constants: compare standing to the corresponding number.

Use the existing effect syntax to set, raise or lower standing, including in the target
passage of a choice. Effects run on every visit; guard one-time rewards with flags or visits.

```markdown
## help_nets

{if: !helped_brannoc}
{set: npc.dagny = max(npc.dagny, 3)}
{set: helped_brannoc = true}
{/if}
[[Ask for testimony -> statement | req: npc.dagny >= 3]]
```

`npc.dagny` works in all expression positions: `{if}` text/shops, choice `if`/`req`,
checks (`wits + npc.dagny + 2d6 >= 9`), effects, interpolation and journal/trigger
conditions. Shop prices remain fixed; gate shop access with an `{if: npc.dagny >= 3}`
block or author separate merchant passages for different price lists.

Known NPC names, scores and threshold labels appear in both the character sheet and
journal. Standing persists across saves and undo; older saves without it load authored
starting values without replaying effects. Updated books retain surviving NPC values,
discard removed NPCs and initialize newly declared starting relationships. As with other
YAML edits, adding NPCs changes the content hash and old saves show the book-updated notice.
The bounded coverage checker includes standing in its state identity and explores
standing-gated paths through normal moves. Gull Point's Dagny rewards helping Brannoc
with a no-favor testimony option; a failed accusation makes her less cooperative.

## Choices

| Syntax                                                         | Meaning                                                                          |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `[[Open the door -> hallway]]`                                 | Always available.                                                                |
| `[[Search the pews -> pews \| if: !visited(pews)]]`            | Hidden unless the condition is true.                                             |
| `[[Pick the lock -> vault \| req: has(lockpick) && dex >= 3]]` | Always shown, but locked (🔒 with the requirement) unless the condition is true. |

In `audience: kids` books, hidden choice conditions can read the adult-selected
`kids.skillLevel`, for example `[[Try the map drawer -> map_drawer | if: kids.skillLevel == "level-1"]]`.
The supported values are `"level-1"` (default) and `"level-2"`. Provide a way
forward for either level. The setting is read-only and stays outside story saves.

## Effects

Effects run when the player enters the passage, top to bottom. Text and choices after an effect see its result.

| Syntax                                                 | Meaning                                                                                                                                                 |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{give: lockpick}` / `{give: gold 5}`                  | Add items (default 1).                                                                                                                                  |
| `{take: gold 3}`                                       | Remove items (never below 0).                                                                                                                           |
| `{stat: hp -2}` / `{stat: str +1}` / `{stat: hp = 10}` | Change or set a stat. Amounts can be expressions, such as `{stat: hp -1d4}`.                                                                            |
| `{xp: +25}` / `{xp: 5 * level}`                        | Award experience (requires leveling settings). The result must be a non-negative safe whole number.                                                     |
| `{set: met_guard = true}`                              | Set a flag. Setting a flag declares it, so you don't need to list it in `book.yaml`. You can also set stats and item counts: `{set: stat.hp = hp + 1}`. |

## XP and leveling

Enable leveling in `book.yaml` with cumulative XP totals. The first entry is level 1 at zero XP;
each following entry unlocks the next level. Totals must be strictly increasing safe whole numbers.

```yaml
leveling:
  thresholds: [0, 25, 75, 150]
  pointsPerLevel: 2
```

`pointsPerLevel` is a non-negative whole number (required). A reward can cross multiple thresholds;
each level grants its points, and the final threshold is the maximum level. XP continues accumulating
at maximum level. `xp` and `level` are reserved, read-only expression names, available even in books
without leveling (0 and 1 respectively). For example: `[[Enter -> guild | req: level >= 2]]`.

The level-up screen spends one point for +1 to any visible stat, without exceeding its maximum.
Players can revise allocations before confirming, or bank unspent points and reopen the screen
from the character sheet. Confirming is an undoable move; it refreshes choices without replaying
passage effects or consuming RNG. Dice outcomes in passage conditions and choice requirements are
cached for that visit and reused after allocation, save/load and undo. Already rendered story text
stays unchanged until the next visit.
Use `{if: !visited(reward_passage)}` in an earlier passage or a flag to make an XP reward one-time;
otherwise passage effects, including XP, run on every visit.

Enemies can specify `xp: 50` in their stat block. This requires leveling settings and awards XP
only on victory, before entering the victory passage, never on defeat or fleeing.

## Skill checks

```markdown
{check: dex + 2d6 >= 9 -> success_id | failure_id | Slip past the guard}
```

The reader shows a 🎲 button with the label (the third part is optional). Clicking it rolls the dice, shows the result and goes to the success or failure passage. When the check is a comparison, the reader shows both sides, for example `dex + 2d6 → 10 >= 9`.

## Learning interactions

Use `{spell: ...}` to build a word from letter tiles or `{math: ...}` to count
objects and answer an addition or subtraction problem. Like combat, both use
`->` to name a destination, but there is only one continue passage and no dice.

```markdown
## gate

Mina points to the picture of a small animal with whiskers. Build its name.

{spell: cat -> garden | tiles: t a c | distractors: m s | hint: Start with the /k/ sound. | hint: The middle sound is /a/. | reveal: Mina arranges the letters for you.}

## garden

Mina puts two shells beside three more. How many are there altogether?

{math: 2 + 3 -> fountain | objects: shells | hint: Count the first group, then count on. | reveal: Mina counts both groups together.}

## fountain

Two of the seven shells go back into the water. How many are left?

{math: 7 - 2 -> shore | objects: shells | max: 10 | hint: Take two away before counting. | reveal: Mina shows you which shells remain.}

## shore

The path opens.
```

- **Spelling:** Use a 2–8-letter ASCII word. Supply each letter once per
  occurrence in `tiles`, preferably out of word order. Optional `distractors`
  add extra single-letter tiles. Tile lists are space-separated.
- **Math:** `objects` names what to count. Operands and results must be whole
  numbers from 0 through `max` (default 10, configurable from 1 through 100).
  The engine accepts number values or text containing decimal digits for answers.
- **Feedback:** Provide one or two `hint` fields in retry order and a `reveal`
  field narrating a character's demonstration. The engine supplies the solution
  separately during the demonstration. A correct answer advances immediately.
  The first two misses give hints (reusing the first if there is only one).
  After the third miss, the player can continue from the demonstration to the
  same destination. Misses do not change health or consume dice.
- **Placement:** Use at most one learning interaction per passage, including
  conditional branches. It cannot share a passage with choices, checks, combat
  or shops. As with other directives, `|` separates fields and `}` closes the
  directive; keep those characters out of the feedback text. Saves and undo
  frames keep the attempt count but not submitted answers or the solution.

## Combat encounters

Declare enemies and optional combat consumables in `book.yaml`:

```yaml
enemies:
  goblin: { name: Vault goblin, hp: 8, attack: 2, defense: 11, damage: 2, fleeDc: 10 }
items:
  potion: { name: Healing potion, heal: 4 }
  antidote: { name: Antidote, cures: [poison] }
  tonic: { name: Restorative tonic, heal: 2, cures: all }
  venom: { name: Venom vial, inflicts: { status: poison, rounds: 2, amount: 1 } }
  bomb: { name: Stun bomb, inflicts: { status: stun, rounds: 1 } }
  battle-tonic: { name: Battle tonic, buffs: { status: strengthened, rounds: 2, amount: 2 } }
inventory: { potion: 1, antidote: 1, venom: 1, battle-tonic: 1 }
```

`cures` removes the listed debuffs from the player, or every active debuff with `all`.
Lists must be nonempty and contain no duplicates. Cure-only items are disabled if none
of their statuses are active. Cures take effect before round-opening status damage;
while stunned, only an item that cures stun can be used. `inflicts` applies one status
to the targeted enemy automatically, without a hit roll. It starts affecting the enemy on the
next round. Both fields support `poison`, `bleed`, `stun`, and `weakened`. Use a positive
whole number for `rounds` and for `amount` (damage per round or attack penalty);
omit `amount` for stun.

`buffs` grants one beneficial status to the player only. It uses a positive whole
`rounds` and `amount`, starts next round, and does not roll dice. Use `strengthened`
for `+amount` to attack and damage, `fortified` for `+amount` defense (adds to
Defend), or `regen` to restore `amount` HP each round up to maximum health.

Using an item spends one copy and takes your combat turn. Items can combine healing,
cures, infliction, and a buff. Outside combat, only the healing component is usable;
combat statuses do not persist after a fight. The Battler and Balance Lab odds
simulate attacking every round without skills, items or fleeing.

Enemy `hp` is required; other defaults are `attack: 0`, `defense: 10`, `damage: 2`, `fleeDc: 10`.
Health, fixed damage and item healing must be positive whole numbers; other enemy stats must be non-negative whole numbers.
Both inline and stock enemies can use `NdS` dice damage with an optional flat modifier, for example `1d8+1`, `2d4` or `2d6-1`.
Use 1 to 100 dice with 2 to 1000 sides each, and make sure the lowest possible total is at least 1.
Combat requires a player `hp` stat whose minimum permits zero. Player `str` and `dex` are optional (default modifiers are zero).

Use `+` to author an ordered group encounter:

```markdown
{combat: goblin + archer + goblin -> victory | defeat | escaped}
```

Groups may contain 1–8 enemies; repeated IDs create separate combatants. The player
chooses a living target for attacks, skills and enemy-targeting items. Enemies retain
independent health, statuses and ability state, then take their turns in the order
listed. Combat ends in victory only after every enemy is defeated or retreats. XP is
awarded per defeated or retreating enemy. Escape ends the whole encounter and checks
the highest `fleeDc` among enemies still fighting. Group state is included in saves;
legacy single-enemy saves keep their existing format. From author playtest mode
or the story map, **Test group fight** opens the full encounter in Battler for
seeded practice without recording it as a solo fight. Coverage explores each
legal target; Battler odds and Balance Lab simulations are solo-only.

For enemies shared across adventures, add templates to `books/bestiary.yaml`:

```yaml
enemies:
  goblin:
    name: Vault goblin
    hp: 8
    attack: 2
    defense: 11
    damage: 1d8+1
    fleeDc: 10
    growth: { hp: 3, attack: 1, defense: 1, damage: 1, fleeDc: 1 }
```

In the book's `book.yaml`, give the enemy a local ID and reference the stock template:

```yaml
enemies:
  gate_guard: { stock: goblin, level: 3, name: Vault gate guard, xp: 50 }
```

Use the local ID (`gate_guard`) in combat directives. The level is fixed for the
story, defaults to 1, and must be a whole number from 1 through 10. For each combat
stat, the compiler uses `base + growth × (level − 1)`; omitted growth is zero.
For dice damage, growth increases only the flat modifier: the example above deals `1d8+3` at level 3.
Growth values are non-negative whole numbers. A reference can override the
name or portrait. XP is a fixed reward set in the book, not a scaled stat, and
requires the book's leveling settings. Inline enemies still use their declared
stats and have no level. Battler lets players try stock templates at any supported
level with a default practice character. Story fights use the book's character
and default to the authored stats. For a story enemy that references a stock
template, Battler can use any level from 1 through 10 while keeping the story
enemy's name, portrait, abilities and affinities. Inline enemies have no growth
template, so their stats cannot be adjusted.

Story fight links include `level` only for an alternate level, so existing links
and seeded fights keep their authored setup. Battler records keep the existing
authored-level history and track alternate levels separately for each origin.
Changing a practice level does not change the in-story encounter.

Inline enemies and shared bestiary templates can declare `abilities`:

```yaml
abilities:
  - { kind: heavy, every: 3, damageBonus: 4 }
  - { kind: enrage, below: 0.5, attackBonus: 2, damageBonus: 1 }
  - { kind: heal, below: 0.4, amount: 3 }
  - { kind: flee, below: 0.2 }
  - { kind: inflict, status: poison, chance: 0.5, rounds: 2, amount: 1 }
```

Each kind may appear once. `below` is a fraction strictly between 0 and 1 and
triggers only when current health is strictly below that fraction of maximum HP.
Bonuses are whole numbers: heavy damage and healing must be positive, and
enrage must give at least one positive bonus without reducing either stat.
Stock references inherit the full list and cannot override it. Growth scales
base stats first, so thresholds use scaled HP, but intervals, bonuses, and
healing amounts stay fixed.

After the player's action, a surviving enemy first **enrages** if eligible.
Enrage persists for the rest of the fight, even after healing. Then, in priority
order regardless of YAML order, the enemy:

1. Releases a pending **heavy attack** using its normal attack roll and the
   listed damage bonus on a hit (in addition to any enrage bonuses).
2. **Flees** if eligible, ending the fight at the victory target with the usual
   XP reward. This does not require the player to have a flee target.
3. **Heals** once if eligible, up to maximum HP, instead of attacking.
4. **Winds up** on rounds divisible by `every` (a whole number of at least 2),
   instead of attacking. The log warns you to Defend against the attack on the
   next round. A wind-up skipped by a higher-priority ability is not rescheduled.
5. Attacks normally otherwise.

Winding up, healing and retreating consume no enemy dice. Enrage and heavy
damage bonuses are flat and added once even on a critical hit.

### Timed combat statuses

An **inflict** ability can apply a status to the player after any surviving hit,
including heavy and critical hits. `chance` is a fraction greater than 0 and at
most 1; `rounds` is a positive whole number. `poison` and `bleed` deal `amount`
damage each round; `weakened` subtracts `amount` from both attack and damage
roll totals (a hit still deals at least 1 damage). For these three, `amount` is a
positive whole number. `stun` skips one action per affected round and takes no
`amount`; use `rounds: 1` to skip only the next action. Rolls use the seed; a
guaranteed infliction uses no extra roll.

After any item cures, poison and bleed tick on the player first. If the player
survives, regeneration heals them, then poison and bleed tick on the enemy.
Lethal status damage ends combat immediately via the normal defeat or victory
target (including XP on victory); regeneration cannot prevent lethal damage.
If both would die, the player is defeated first. Statuses present at
round start count down once and apply through that round, including the last
one; newly applied statuses start next round. A stunned player skips their action
unless they use an item that cures their stun. A stunned enemy skips all
abilities for the round, keeping any pending heavy attack for its next action.

Each side can have one of each allowed kind. Reapplying it keeps the longer remaining
duration and stronger amount without adding them together. Strengthened and
weakened coexist; their modifiers offset each other, and damage on a player hit
still has a minimum of 1. Strengthened adds its flat bonus only once on a
critical hit. Statuses on both
sides expire when combat ends. In engine code, `applyStatus(combat, side, status)`
and `clearStatus(combat, side, kind)` mutate an active combat draft; `side` is
`player` or `enemy` (buffs require `player`). Use `{ kind, rounds, amount }`,
omitting `amount` for stun.

### Player skills

Declare a skill with a unique ID, `name`, `description`, and either one `effect`
or a non-empty `effects` list in `book.yaml`. The IDs `__proto__`, `constructor`,
and `prototype` are reserved. Grant a skill in `origins.<id>.skills`, in
`leveling.skills` at a reachable level, or both. A level grant stays learned at
higher levels. Grants are book-specific, even when a campaign carries the
character's XP forward.

```yaml
skills:
  cleave:
    name: Cleave
    description: Strike with +1 attack and +3 damage.
    cooldown: 1
    usesPerFight: 2
    effect: { kind: strike, attackBonus: 1, damageBonus: 3 }
  rally:
    name: Rally
    description: Catch your breath and brace for the next blow.
    usesPerFight: 1
    effects:
      - { kind: heal, amount: 4 }
      - { kind: buff, status: fortified, rounds: 2, amount: 3 }
origins:
  guard:
    name: Guard
    description: Trained at the gate.
    skills: [cleave, rally]
leveling:
  thresholds: [0, 25, 75]
  pointsPerLevel: 2
  skills: { 3: [cleave] }
```

| Effect    | Fields and behavior                                                                                                                                                                                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `heal`    | `amount` is a positive whole number. Restores that much HP immediately, up to the player's normal HP cap.                                                                                                                                                                                                                                                                      |
| `buff`    | `status` is `strengthened`, `fortified`, or `regen`. Supply positive whole `rounds` and `amount`. Applies to the player from the next round.                                                                                                                                                                                                                                   |
| `strike`  | `attackBonus` and `damageBonus` are non-negative whole numbers. Omitted bonuses default to zero; `null` and numeric strings are invalid. At least one bonus must be positive unless `element` is set. The strike uses normal attack, critical and fumble rules. Flat bonuses apply once, even on a critical hit. Optional `element` sets its [damage type](#elemental-damage). |
| `inflict` | `status` is `poison`, `bleed`, `weakened`, or `stun`. Supply positive whole `rounds` and `amount` (omit `amount` for stun). Applies to the enemy from the next round, with no separate hit roll.                                                                                                                                                                               |

Effects resolve in this order: heal, buff, strike, inflict. Effects of the same
kind resolve in list order. A skill can contain at most one strike. Without a
strike, enemy debuffs land automatically; with a strike, they only land if it
hits and the enemy survives. Elemental immunity prevents the strike's damage,
not the debuff on a successful hit.

Using a skill takes one combat action, even if a strike misses. `cooldown` and
`usesPerFight`, if present, are positive whole numbers. With `cooldown: 1`, you
must take one intervening round before you can use the skill again. Without a
cooldown you can use it on consecutive rounds; without `usesPerFight` there is
no per-fight use limit. Stunned players cannot use skills. The reader shows
learned skills and why they are unavailable. Cooldowns and uses survive saving
and undo during the fight; both reset for the next encounter. Older saves with no
skill usage history start with all learned skills ready.

### Elemental damage

Damage types are a fixed, built-in list: `physical`, `fire`, `frost`, `lightning`
and `poison`. Player attacks are `physical` unless something sets an element:

- A strike effect's `element` applies to that strike. A strike with an
  element may leave both bonuses at zero.
- Otherwise, the equipped gear's `element` applies to Attack and to strikes
  without their own element. `element` is allowed only on items with `equip`.

```yaml
items:
  torch: { name: Torch, equip: { dex: -1 }, element: fire }
skills:
  frost_lance:
    name: Frost lance
    description: A freezing thrust.
    effect: { kind: strike, damageBonus: 1, element: frost }
```

Inline enemies and bestiary templates can list elements under `weak`, `resist`
and `immune`. Each list must be nonempty, contain only known elements without
repeats, and no element may appear in more than one list. `physical` is allowed.
Stock references inherit the template's lists unchanged at every level and cannot
override them.

```yaml
enemies:
  goblin: { stock: goblin } # bestiary template with weak: [fire]
  wisp: { name: Marsh wisp, hp: 6, weak: [frost], resist: [physical], immune: [lightning] }
```

A hit first resolves as usual: the seeded d20, crit dice, flat strength, status
and skill bonuses (added once), and the minimum of 1. The affinity then scales
that total: **weak** deals ×1.5 rounded up (1 becomes 2), **resist** halves it
rounded down with a minimum of 1, and **immune** deals 0. The hit and its dice
are still rolled and logged, so seeds replay identically. The combat log and
toasts read, for example, `dealt 23 fire damage (super effective).`, `dealt 3
frost damage (resisted).` or `dealt 0 lightning damage (immune).`; untyped
physical hits keep the plain `dealt N damage.` wording.

Only player hits are typed. Enemy attacks, poison and bleed ticks, and
item `inflicts` effects ignore affinities, and players have no resistances.
Elements add no save data, so older saves load unchanged.

The reader shows the current element on the Attack button, elemental strikes on
skill buttons and elemental gear in the inventory. Battler setup and the
bestiary show an opponent's affinities only after you have fought it, matching the
unfought silhouettes; the Balance lab always lists them. Odds and the Balance lab
use the practice character's equipped gear, which is none by default.

### Combat passages

```markdown
## guardian

A goblin bars your way.
{combat: goblin -> treasure | death | entrance}
```

Targets are victory, defeat and optional successful fleeing, in that order. Enemy ids and all targets are validated and combat targets count toward passage reachability.
Only one combat directive is allowed per passage, including conditional branches. Other passage choices and checks are unavailable during the fight.

Each action takes one round. Attack rolls `1d20 + str` against enemy defense; a hit deals `max(1, 1d6 + str)` damage.
Defend adds 5 to player defense for that round. Use item consumes one combat item and applies its effects; healing is clamped to the health maximum.
Outside combat, the reader's inventory also lets the player use a healing item when below maximum health; this is an undoable move that consumes no dice and refreshes the current passage's requirements.
Flee rolls `1d20 + dex` against `fleeDc`; without a flee target the action is disabled.
Unless defeated or successfully escaped, the enemy rolls `1d20 + attack` against `10 + dex` (plus the Defend bonus).
On a hit, it deals fixed damage or rolls its damage dice using the seeded RNG. The combat log shows the resulting damage; misses and fixed damage consume no damage rolls.
Attack rolls for both sides use the natural (unmodified) d20: a natural 20 is a **critical hit** that always hits regardless of defense and rolls the damage dice twice, adding modifiers once (player max(1, 2d6 + str); enemy dice damage 2×count dice plus the modifier; fixed enemy damage doubles). A natural 1 is a **fumble** that always misses. The log marks them as critical hit, dealt N damage and umble, missed. Flee rolls have no criticals or fumbles.
Ties hit or escape. Zero enemy health routes to victory immediately; zero player health routes to defeat before global passage triggers run.

The reader displays both sides' active statuses and a round-by-round dice log, including the final outcome after leaving combat.
Re-entering the encounter starts a fresh fight. Saves and undo retain enemy health, round, log, ability state, statuses, skill usage and RNG without replaying passage effects; loading or undoing and repeating an action produces the same dice. Older saves without statuses load with neither side affected.

## Music and sound

Music and sound effects are on by default; readers can turn them off or adjust volumes from the **Sound** settings.
Sound effects play automatically for choices, dice, combat hits and misses, healing, victory,
defeat, fleeing, level-ups, trades, gear changes and endings. Optionally choose the music in
`book.yaml`:

```yaml
audio:
  music: tomb-ambience # default track for this book
  combat: battle-theme-a # track while a fight is active
  passages: # per-passage overrides
    lamp_room: tomb-ambience
    epilogue: none # silence
```

Every setting is optional. Without one, the reader plays `tomb-ambience` and `battle-theme-a` during
combat. Use `none` for silence. Combat music takes precedence over passage overrides.
Available tracks are listed in `apps/reader/src/audio/catalog.ts`: `tomb-ambience`,
`battle-theme-a` and `beach-where-dreams-die`. Unknown tracks, settings or passages fail the build.
Audio settings are presentation only: changing them does not change the book version, so
existing saves keep loading without the "book was updated" notice.

To add a track, put an MP3 under `apps/reader/public/audio/music/`, catalogue it with its
source, author and license (CC0 or CC BY only), and credit it in `apps/reader/src/ui/Credits.tsx`.

## Conditional text

```markdown
{if: met_guard}
"Back again?" the guard grunts.
{else}
The guard lifts her hood.
{/if}
```

Conditionals can be nested and work inline as well: `You have {if: has(torch)}a torch{else}nothing{/if}.` Choices, checks and effects inside a conditional only apply when its branch is taken.

## Interpolation

`{{hp}}`, `{{stat.hp}}`, `{{player.name}}` and `{{gold * 2}}`: any expression works. Values are HTML-escaped.

## Expressions

Conditions, amounts and interpolations share one small expression language. It is parsed by the site itself and never run as JavaScript.

- **Values:** numbers, `true`/`false` and `"text"`.
- **Names:** a bare name looks up a stat, then a flag, then an item count. Use `stat.x`, `flag.x`, `item.x` or `visited.passage_id` to be explicit. `player.name` is the player's name and `player.origin` is the chosen origin ID (or `""`). Flags that have not been set yet are `false`.
- **Dice:** `1d6`, `2d6`, `d20`. Dice can't be used in triggers. Because a bare `d20` always reads as a roll, a stat, item or flag can't be named like dice (`d20`, `d6`).
- **Operators:** `+ - * / %` (division rounds toward zero), `== != < <= > >=`, `&& || !`, or the words `and or not`, and parentheses.
- **Functions:** `has(item)` or `has(item, 3)`, `count(item)`, `visited(passage)`, `min(a, b, …)`, `max(a, b, …)`, `abs(n)`.

## Run journal

The reader keeps a journal for every run. It always records the player's path: each choice,
check result and combat outcome, newest first. Books can add a `journal` section with notes that
appear while their conditions hold:

```yaml
journal:
  decisions:
    guard_bribed: The chapel guard has agreed to let you pass. # shown while guard_bribed is truthy
  discoveries:
    sigil: A coral-crusted sigil matches the hollow in the vault door. # an item id works too
    gauntlet_found: { text: A dead delver's gauntlet could force the door., if: visited(rubble_ok) }
  leads:
    open_vault:
      text: Find a way through the bronze vault door.
      if: visited(vault_door) # when the lead appears
      until: visited(vault) # when it is resolved (shown struck through)
```

Each entry needs `text`. The shorthand `id: text` uses the id itself as the `if` condition, so
the id must name a stat, flag or item. Only leads can use `until`. Conditions use the expression
language without dice. Notes are derived from the current state, so they follow undo, loading and
playtest edits. The path (up to 200 moves) is part of the save; older saves start with an empty path.

## Author playtesting

Add `?debug` before the URL hash, for example `/?debug#/book/sunken-vault`.
Without this query parameter there is no playtest panel and all dice use the normal
seeded generator. This is an author convenience, not an access-control boundary.

- **Jump:** select any passage, bypassing choice locks and active combat. Normal entry
  effects (including XP), visits and triggers still run; triggers may redirect you.
  Jumping back into an encounter starts a fresh fight.
- **Edit state:** stats, inventory and flags use JSON objects. Include all stat ids,
  even hidden stats; stats clamp to the book's bounds. Inventory accepts known item ids
  with non-negative whole counts; omitted items have zero count. Flags accept boolean,
  finite number or text values; omitted declared flags reset to their book defaults.
  Changing XP automatically aligns level; changing level sets XP to its threshold.
  Unspent points must fit that level's earned allowance. Books without leveling keep
  XP/level/points at 0/1/0. Active combat cannot have zero player health: jump out first.
- **Force dice:** minimum, maximum or an exact face applies to every die in subsequent
  checks and combat rounds, including damage and enemy attacks. An exact value outside
  any rolled die's range rejects the entire move. Passage text/effect dice are not
  forced. Each forced die still advances the seeded RNG once, just as a normal die.
  Different outcomes may naturally change which dice are rolled. Forcing the maximum makes
  every combat attack roll a critical hit and forcing the minimum makes it a fumble.
- **Story map:** a read-only graph of every passage, laid out left to right by the
  fewest moves from the start. Arrows show choices, check success/failure and combat
  victory/defeat/flee; dashed arrows are conditional. The current passage is
  highlighted, visited passages are shaded and rounded boxes are endings (⚡ marks
  trigger targets). Hover for the source file and outcomes. Selecting a passage uses
  the same rules as **Jump**. **Test this fight** opens a practice battle for the
  passage's enemy, even if the combat directive is conditional. The author panel
  also offers the link during active combat. Battler uses fresh starting stats
  and inventory for your current origin, if known, and opens in a new tab so your
  playtest stays in place. The map is only shown with `?debug`.
- **Balance lab:** open **Balance lab** from Battler with `?debug`, or visit
  `/?debug#/battler/lab`. The stock grid compares every enemy level against the
  stock practice character. Each book gets a table of its enemies versus every
  authored origin (or the default character for books without origins). The story
  level selector changes only enemies that reference a stock template; inline enemies
  always use their authored stats.
  Each cell uses the same deterministic, attack-only policy as Battler's win-odds
  preview, with 100 seeds and a 40-round cap. The win rate is out of all 100
  fights; average rounds includes unfinished fights at the cap. A win rate of
  98% or higher is flagged **Too easy**, and 5% or lower **Near-impossible**.
  These estimates don't account for items, fleeing, or story progression. Results
  fill in one matchup at a time; each cell opens the corresponding fresh practice
  battle without modifying story progress.
- **Live enemy editor:** open it from Battler or the Balance lab with `?debug`,
  or visit `/?debug#/battler/editor`. Start with a blank enemy, a compiled story
  enemy (including its authored level's stats), or a stock template. Edit stats,
  damage dice, abilities, affinities and portraits using the same validation as
  the compiler. Choose a default, story origin, or custom practice character
  for the live, attack-only estimate. Stock templates preview at a chosen level
  using their growth rates; **Fight it** snapshots the resulting stats. The
  seed, **Copy link**, and rematches work as in other practice fights, but
  edited fights do not affect bestiary records or story progress, and their links
  work without `?debug`.
  **Copy YAML** exports an `enemies:` mapping for `book.yaml` or `bestiary.yaml`.
  Paste the entry into an existing `enemies:` mapping rather than adding a second
  one. Story exports are inline stat blocks, not stock references; story XP still
  requires leveling settings. Stock exports contain level-1 stats and growth,
  not the scaled preview stats. Portrait paths must point to assets available on
  the site. Drafts are not saved to your source files.
- **Coverage checker:** expand **Soft-lock and coverage checker** and select **Check book
  coverage**. It starts isolated runs for every origin (or the default start in books
  without origins), without touching saves, undo or ending discoveries. Reports include
  named endings not reached, hidden/locked choices never enabled in the sample, and
  witnessed states with no usable choice or check despite having authored exits.
  Active combat and genuine terminal passages are not mistaken for locked choices.
  Each soft-lock includes its passage/source location, origin, seed and move sequence.
  Equipment changes and stat-point allocations are explored before calling a state
  trapped; available points defer the diagnosis until spent.

The checker uses real engine moves, including triggers, entry effects, combat, gear
and level-up allocations. The default budget is at most 4,000 states, 60 moves per
route, and seeds 1 and 42, divided across origins and seeds. Check/combat dice sample
minimum, maximum and seeded rolls; passage-effect and gate dice remain seeded.
Search alternates deeper routes with passage-first routes. States differing only in
RNG, logs or rendered prose share a sample; visits and cached gate contexts remain
distinct. Choice coverage groups identical labels/targets within a passage.

**This is bounded sampling, not a proof of unreachability or freedom from soft-locks.**
Intermediate dice results, combinations of different die faces, long loops and paths
outside the budget can be missed. Even “sample exploration finished” describes only
the sampled state space. Review uncovered routes manually using the story map and
playtest controls; a legitimate conditional terminal passage should be declared as a
named ending. The exported engine `checkCoverage(book, { maxStates, maxDepth, seeds })`
returns the same report for automated author checks; pass `starts: GameState[]` instead of
seeds to explore from specific starting states, such as a campaign sequel's imported
states (see [campaign coverage](campaign-format.md#coverage)). `coverageSteps` yields progress
for responsive interfaces. Execution errors are surfaced, not counted as coverage.

Both bundled books have regression checks covering every named ending and authored
choice with the default sample, with no witnessed soft-locks. Gull Point's expired
clock intentionally removes investigation routes while leaving the magistrate
available; losing outcomes and returning the chalice are intentional endings.

Edits refresh available choices/checks, but do not replay passage text, effects,
triggers or combat initialization. Jump again to refresh rendered text. Every edit
and jump supports in-memory undo. Debug sessions leave the normal autosave and
its undo history untouched; manual save slots and export/import remain available
and share the reader's storage. The dice setting is
session-only UI state, not part of a save or undo snapshot; set it back to normal,
reload, or remove `?debug` to disable forcing. Edited game state remains until undone,
loaded, restarted or reloaded.

## Saves

Progress autosaves to the browser after every move. Players can also:

- undo up to 50 moves, including after reload or reopening the app offline
- use three manual save slots
- export a save to a JSON file and import it again
- back up every book's saves along with the rest of their progress and settings in one file, and
  restore it ([Back up and restore](../README.md#back-up-and-restore))

Undo snapshots are stored atomically with each book's autosave, with a 512 KB
UTF-8 budget in addition to the 50-move limit; oldest snapshots are dropped first.
Each restored snapshot passes the same validation and migration as a normal save;
incompatible or damaged entries are discarded independently. Starting a new run
(including an origin or seed confirmation) clears undo. Cancelling a picker does
not. Manual slots and exported files do not include undo history, and older saves
remain compatible. If browser storage is full, the reader retries without undo
and warns the player; if even the current run cannot be saved, it stays playable
in memory and can be exported before closing.

Saves remember the dice RNG state and passage-gate rolls, so reloading a save doesn't let the player reroll. If you edit a book, older saves still load as long as the passage they're on still exists. The reader warns that the book has changed; XP and unspent points are retained, and the level is recalculated against the updated thresholds. A save made mid-fight adopts the passage's current combat outcomes, and enemy health is capped at the enemy's new maximum. If an autosave can't be restored, the reader keeps it as a backup and starts a new run without replacing the original until the player makes a move.
XP, level and unspent stat points are saved too. Legacy saves without these fields start at level 1
with zero XP and points; loading never replays passage effects or combat rewards.
The player's origin and equipped gear are part of the save. Ending discoveries are stored separately
in the browser and are not included in exported saves. The journal's path is saved with the run;
save slots show its last move.
