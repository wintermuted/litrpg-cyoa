import { compileBook } from './compile';
import {
  EngineError,
  type CombatLogEntry,
  type CombatLogLine,
  type Diagnostic,
  type EngineMessage,
  type EngineMessageKey,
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

/** An invalid enemy definition and the one problem the enemy validators report for it. */
export interface EnemyDefinitionProblem {
  /** Whether the definition is an inline story enemy or a stock template. */
  format: 'story' | 'stock';
  /** The enemy's id. */
  id: string;
  /** The enemy's raw mapping. */
  def: Record<string, unknown>;
  /** The problem `validateEnemyDefinition` returns as its only error. */
  problem: Diagnostic;
}

/** Returns an {@link EnemyDefinitionProblem} for an enemy with the id `rat`. */
function ratProblem(
  format: 'story' | 'stock',
  def: Record<string, unknown>,
  key: EngineMessageKey,
  params: Record<string, string | number | readonly string[]>,
  message: string,
): EnemyDefinitionProblem {
  return {
    format,
    id: 'rat',
    def,
    problem: { key, params: { id: 'rat', ...params }, message },
  };
}

/** One invalid enemy definition for each problem the enemy validators report. */
export const ENEMY_DEFINITION_PROBLEMS: readonly EnemyDefinitionProblem[] = [
  {
    format: 'story',
    id: 'Bad id',
    def: { hp: 1 },
    problem: {
      key: 'compile.enemy.invalidEntry',
      params: { id: 'Bad id' },
      message: "Enemy 'Bad id' must have a valid id and a stat mapping",
    },
  },
  {
    format: 'story',
    id: 'rat',
    def: { hp: 1, portrait: 'rat.gif' },
    problem: {
      key: 'compile.portrait',
      params: { field: 'enemies.rat.portrait' },
      message: "'enemies.rat.portrait' must be a relative AVIF, JPEG, PNG or WebP path",
    },
  },
  ratProblem(
    'story',
    { stock: 'rat' },
    'compile.enemy.notInline',
    {},
    "Enemy 'rat' must be an inline stat mapping",
  ),
  ratProblem(
    'story',
    { hp: 1, level: 2 },
    'compile.enemy.levelNeedsStock',
    {},
    "Enemy 'rat' must reference a stock enemy to set level or growth",
  ),
  ratProblem(
    'story',
    { hp: 0 },
    'compile.enemy.positiveNumber',
    { field: 'hp' },
    "Enemy 'rat' hp must be a positive whole number",
  ),
  ratProblem(
    'story',
    { hp: 1, xp: -1 },
    'compile.enemy.nonNegativeNumber',
    { field: 'xp' },
    "Enemy 'rat' xp must be a non-negative whole number",
  ),
  ratProblem(
    'story',
    { hp: 1, damage: 'lots' },
    'compile.enemy.damage',
    {},
    "Enemy 'rat' damage must be a positive whole number or dice expression like 1d8+1",
  ),
  ratProblem(
    'story',
    { hp: 1, damage: '1d1' },
    'compile.enemy.damageDice',
    {},
    "Enemy 'rat' damage dice must use 1 to 100 dice with 2 to 1000 sides",
  ),
  ratProblem(
    'story',
    { hp: 1, damage: '1d6-1' },
    'compile.enemy.damageMinimum',
    {},
    "Enemy 'rat' damage must roll at least 1 even when every die rolls its minimum",
  ),
  ratProblem(
    'story',
    { hp: 1, damage: '1d6+9007199254740990' },
    'compile.enemy.damageUnsafe',
    {},
    "Enemy 'rat' damage exceeds the safe integer range",
  ),
  ratProblem(
    'story',
    { hp: 1, weak: [] },
    'compile.enemy.affinityList',
    {
      field: 'weak',
      values: ['physical', 'fire', 'frost', 'lightning', 'poison'],
    },
    "Enemy 'rat' weak must be a nonempty list of distinct elements (physical, fire, frost, lightning, poison)",
  ),
  ratProblem(
    'story',
    { hp: 1, weak: ['fire'], immune: ['fire'] },
    'compile.enemy.affinityRepeated',
    { value: 'fire' },
    "Enemy 'rat' lists 'fire' in more than one of weak, resist and immune",
  ),
  ratProblem(
    'story',
    { hp: 1, abilities: 'heavy' },
    'compile.enemy.abilitiesList',
    {},
    "Enemy 'rat' abilities must be a list",
  ),
  ratProblem(
    'story',
    { hp: 1, abilities: [{ kind: 'dance' }] },
    'compile.enemy.abilityKind',
    { field: 'abilities[0]' },
    "Enemy 'rat' abilities[0] must have kind 'heavy', 'enrage', 'heal', 'flee' or 'inflict'",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      abilities: [
        { kind: 'flee', below: 0.5 },
        { kind: 'flee', below: 0.25 },
      ],
    },
    'compile.enemy.abilityDuplicate',
    { field: 'abilities[1]', value: 'flee' },
    "Enemy 'rat' abilities[1] duplicates ability 'flee'",
  ),
  ratProblem(
    'story',
    { hp: 1, abilities: [{ kind: 'flee', below: 0.5, every: 2 }] },
    'compile.enemy.abilityUnknownField',
    { field: 'abilities[0]', value: 'every' },
    "Enemy 'rat' abilities[0] has unknown field 'every'",
  ),
  ratProblem(
    'story',
    { hp: 1, abilities: [{ kind: 'heavy', every: 1, damageBonus: 1 }] },
    'compile.enemy.abilityWholeNumber',
    { field: 'abilities[0].every', min: 2 },
    "Enemy 'rat' abilities[0].every must be a whole number of at least 2",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      abilities: [{ kind: 'inflict', status: 'burn', chance: 0.5, rounds: 1, amount: 1 }],
    },
    'compile.enemy.inflictStatus',
    { field: 'abilities[0].status' },
    "Enemy 'rat' abilities[0].status must be 'poison', 'bleed', 'stun' or 'weakened'",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      abilities: [{ kind: 'inflict', status: 'poison', chance: 2, rounds: 1, amount: 1 }],
    },
    'compile.enemy.inflictChance',
    { field: 'abilities[0].chance' },
    "Enemy 'rat' abilities[0].chance must be a fraction greater than 0 and at most 1",
  ),
  ratProblem(
    'story',
    { hp: 1, abilities: [{ kind: 'flee', below: 1 }] },
    'compile.enemy.abilityBelow',
    { field: 'abilities[0].below' },
    "Enemy 'rat' abilities[0].below must be a fraction greater than 0 and less than 1",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      abilities: [{ kind: 'enrage', below: 0.5, attackBonus: 0, damageBonus: 0 }],
    },
    'compile.enemy.enrageBonus',
    { field: 'abilities[0]' },
    "Enemy 'rat' abilities[0] must increase attack or damage",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      damage: 2 ** 52,
      abilities: [{ kind: 'heavy', every: 2, damageBonus: 1 }],
    },
    'compile.enemy.abilityDamageUnsafe',
    {},
    "Enemy 'rat' damage with abilities exceeds the safe integer range",
  ),
  ratProblem(
    'story',
    {
      hp: 1,
      attack: Number.MAX_SAFE_INTEGER - 10,
      abilities: [{ kind: 'enrage', below: 0.5, attackBonus: 1, damageBonus: 0 }],
    },
    'compile.enemy.abilityAttackUnsafe',
    {},
    "Enemy 'rat' attack with abilities exceeds the safe integer range",
  ),
  ratProblem(
    'stock',
    { name: 'Rat', hp: 1, growth: { hp: Number.MAX_SAFE_INTEGER } },
    'compile.enemy.scaledUnsafe',
    { field: 'hp', level: 10 },
    "Enemy 'rat' hp exceeds the safe integer range at level 10",
  ),
  ratProblem(
    'stock',
    { name: 'Rat', hp: 1, xp: 1 },
    'compile.stock.unknownField',
    { value: 'xp' },
    "Stock enemy 'rat' has unknown field 'xp'",
  ),
  ratProblem('stock', { hp: 1 }, 'compile.stock.name', {}, "Stock enemy 'rat' needs a name"),
  ratProblem(
    'stock',
    { name: 'Rat', hp: 1, growth: 3 },
    'compile.stock.growthMapping',
    {},
    "Stock enemy 'rat' growth must be a stat mapping",
  ),
  ratProblem(
    'stock',
    { name: 'Rat', hp: 1, growth: { xp: 1 } },
    'compile.stock.growthUnknownStat',
    { value: 'xp' },
    "Stock enemy 'rat' has unknown growth stat 'xp'",
  ),
  ratProblem(
    'stock',
    { name: 'Rat', hp: 1, growth: { hp: -1 } },
    'compile.stock.growthNumber',
    { field: 'growth.hp' },
    "Stock enemy 'rat' growth.hp must be a non-negative whole number",
  ),
];
