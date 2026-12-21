import { compileBook } from './compile';
import {
  EngineError,
  type CombatLogEntry,
  type CombatLogLine,
  type EngineMessage,
} from './messages';
import type { BookDef } from './types';

/** Front matter for the shared test book: stats, items, a flag and a death trigger. */
export const TEST_YAML = `
title: Test Book
author: Tester
start: start
stats:
  hp: { name: Health, default: 5, min: 0, max: 5 }
  dex: 3
items:
  key: Brass key
  gold: Gold
inventory: { gold: 2 }
flags:
  opened: false
triggers:
  - if: hp <= 0
    goto: dead
`;

/** Passages for the shared test book, covering locked and hidden choices, checks and triggers. */
export const TEST_MD = `# Test passages

## start
You have {{gold}} gold.
{give: key}
[[Open the door -> door | req: has(key)]]
[[Secret path -> secret | if: opened]]
[[Buy a sword -> shop | req: gold >= 5]]
{check: dex + 1d6 >= 4 -> win | lose | Leap the gap}
{check: 1d6 > 6 -> win | lose | Impossible}
[[Get hurt -> hurt]]

## door
{set: opened = true}
{if: opened}Opened.{else}Closed.{/if}
[[Back -> start]]

## secret
Secret.

## shop
Shop.

## hurt
{stat: hp -10}
Ouch.

## win
Win!

## lose
Lose.

## dead
Dead.
`;

/**
 * Compiles a test book from one front-matter file and one passage file named `story.md`.
 *
 * @param yaml - The front matter. Defaults to `TEST_YAML`.
 * @param md - The passages. Defaults to `TEST_MD`.
 * @returns The compile result, including any errors.
 */
export function compileFixture(yaml = TEST_YAML, md = TEST_MD) {
  return compileBook('test-book', yaml, [{ file: 'story.md', text: md }]);
}

/**
 * Returns the shared test book.
 *
 * @throws `Error` listing the compile errors if the book doesn't compile.
 */
export function testBook(): BookDef {
  const out = compileFixture();
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

/** Front matter for a learning test book with a named ending. */
export const LEARNING_YAML = `
title: Shell Trail
start: start
stats:
  hp: { name: Health, default: 5, min: 0, max: 5 }
endings:
  shore: Shell Collector
`;

/** Passages for the learning book: a spelling puzzle, then a counting puzzle. */
export const LEARNING_MD = `## start
Mina points to the animal.
{spell: cat -> garden | tiles: t a c | distractors: m s | hint: Listen for /k/. | hint: Listen for /a/ in the middle. | reveal: Mina arranges the letters.}

## garden
Mina sets out some shells.
{math: 7 - 2 -> shore | objects: shells | hint: Take two away. | reveal: Mina counts the remaining shells.}

## shore
The path opens!
`;

/** Front matter for the combat test book: a goblin and a healing potion. */
export const COMBAT_YAML = `
title: Combat book
start: fight
stats:
  hp: { default: 10, min: 0, max: 10 }
  str: 2
  dex: 3
items:
  potion: { name: Potion, heal: 4 }
inventory: { potion: 1 }
enemies:
  goblin: { name: Goblin, hp: 20, attack: 0, defense: 10, damage: 2, fleeDc: 10 }
`;

/** Passages for the combat test book: one fight with victory, defeat and flee outcomes. */
export const COMBAT_MD = `
## fight
{give: potion}
{combat: goblin -> win | lose | escape}
[[Leave -> escape]]
{check: 1d6 > 0 -> win | lose}
## win
Victory.
## lose
Defeat.
## escape
Escaped.
`;

/**
 * Returns a compiled combat test book.
 *
 * @param yaml - The front matter. Defaults to `COMBAT_YAML`.
 * @param md - The passages. Defaults to `COMBAT_MD`.
 * @throws `Error` listing the compile errors if the book doesn't compile.
 */
export function combatBook(yaml = COMBAT_YAML, md = COMBAT_MD): BookDef {
  const out = compileFixture(yaml, md);
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

/** Front-matter lines adding three skills, an origin that grants two, and a level-2 grant. */
export const SKILLS_YAML = `
skills:
  cleave:
    name: Cleave
    description: A committed swing.
    cooldown: 1
    usesPerFight: 2
    effect: { kind: strike, attackBonus: 2, damageBonus: 3 }
  brace:
    name: Brace
    description: Raise your defenses.
    effect: { kind: buff, status: fortified, rounds: 2, amount: 3 }
  daze:
    name: Daze
    description: Stun the enemy.
    effect: { kind: inflict, status: stun, rounds: 1 }
origins:
  guard:
    name: Guard
    description: Trained at the gate.
    skills: [cleave, brace]
leveling:
  thresholds: [0, 10, 30]
  pointsPerLevel: 0
  skills: { 2: [daze, cleave] }
`;

/**
 * Returns the player-facing message of the {@link EngineError} a call throws.
 *
 * @throws `Error` if the call returns, or throws anything other than an `EngineError`.
 */
export function thrownMessage(call: () => unknown): EngineMessage {
  try {
    call();
  } catch (error) {
    if (error instanceof EngineError) return error.engineMessage;
    throw error;
  }
  throw new Error('Expected the call to throw an EngineError');
}

/**
 * Returns the entries of a combat log written by the current engine.
 *
 * @throws `Error` if the log holds a legacy text line.
 */
export function logEntries(lines: readonly CombatLogLine[] | undefined): CombatLogEntry[] {
  return (lines ?? []).map((line) => {
    if (typeof line === 'string') throw new Error(`Unexpected legacy log line: ${line}`);
    return line;
  });
}
