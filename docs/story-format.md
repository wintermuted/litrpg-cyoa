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

```yaml
title: The Sunken Vault          # required
author: wintermuted
description: Shown on the library card.
cover: { emoji: "🗝️", color: "#2f3b5c" }
start: chapel                    # required: the first passage id
player: { name: Wren }           # available as {{player.name}}

stats:                           # numbers shown on the character sheet
  hp: { name: Health, default: 10, min: 0, max: 10 }
  luck: 3                        # shorthand for { default: 3 }
  secret_score: { default: 0, hidden: true }

items:                           # the item catalog
  gold: Gold coins               # shorthand for { name: Gold coins }
  lockpick: { name: Lockpick, description: Shown as a tooltip. }

inventory: { gold: 5 }           # what the player starts with

flags:                           # story variables: true/false, numbers or text
  met_guard: false

triggers:                        # checked after every passage
  - if: hp <= 0
    goto: death
```

Stats, items and flags share one namespace, so an id can only be used once. Ids use letters, digits and `_`. Stats are clamped to their `min` and `max`.

## Passages

A passage starts with a `## passage_id` heading and runs until the next one. Everything else is ordinary Markdown. A `# Title` line or HTML comment before the first passage is ignored, so you can label files.

```markdown
## chapel
Rain hammers the broken roof. You have {{gold}} gold.

[[Approach the guard -> guard]]
```

A passage with no choices and no checks is an **ending**. The reader shows "The End" with a "Play again" button.

## Choices

| Syntax | Meaning |
|---|---|
| `[[Open the door -> hallway]]` | Always available. |
| `[[Search the pews -> pews \| if: !visited(pews)]]` | Hidden unless the condition is true. |
| `[[Pick the lock -> vault \| req: has(lockpick) && dex >= 3]]` | Always shown, but locked (🔒 with the requirement) unless the condition is true. |

## Effects

Effects run when the player enters the passage, top to bottom. Text and choices after an effect see its result.

| Syntax | Meaning |
|---|---|
| `{give: lockpick}` / `{give: gold 5}` | Add items (default 1). |
| `{take: gold 3}` | Remove items (never below 0). |
| `{stat: hp -2}` / `{stat: str +1}` / `{stat: hp = 10}` | Change or set a stat. Amounts can be expressions, such as `{stat: hp -1d4}`. |
| `{set: met_guard = true}` | Set a flag. Setting a flag declares it, so you don't need to list it in `book.yaml`. You can also set stats and item counts: `{set: stat.hp = hp + 1}`. |

## Skill checks

```markdown
{check: dex + 2d6 >= 9 -> success_id | failure_id | Slip past the guard}
```

The reader shows a 🎲 button with the label (the third part is optional). Clicking it rolls the dice, shows the result and goes to the success or failure passage. When the check is a comparison, the reader shows both sides, for example `dex + 2d6 → 10 >= 9`.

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
- **Names:** a bare name looks up a stat, then a flag, then an item count. Use `stat.x`, `flag.x`, `item.x` or `visited.passage_id` to be explicit. `player.name` is the player's name. Flags that have not been set yet are `false`.
- **Dice:** `1d6`, `2d6`, `d20`. Dice can't be used in triggers.
- **Operators:** `+ - * / %` (division rounds toward zero), `== != < <= > >=`, `&& || !`, or the words `and or not`, and parentheses.
- **Functions:** `has(item)` or `has(item, 3)`, `count(item)`, `visited(passage)`, `min(a, b, …)`, `max(a, b, …)`, `abs(n)`.

## Saves

Progress autosaves to the browser after every move. Players can also:

- undo up to 50 moves
- use three manual save slots
- export a save to a JSON file and import it again

Saves remember the dice RNG state, so reloading a save doesn't let the player reroll. If you edit a book, older saves still load as long as the passage they're on still exists. The reader warns that the book has changed.
