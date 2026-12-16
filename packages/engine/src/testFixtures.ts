import { compileBook } from './compile';
import type { BookDef } from './types';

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

export function compileFixture(yaml = TEST_YAML, md = TEST_MD) {
  return compileBook('test-book', yaml, [{ file: 'story.md', text: md }]);
}

export function testBook(): BookDef {
  const out = compileFixture();
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

export const LEARNING_YAML = `
title: Shell Trail
start: start
stats:
  hp: { name: Health, default: 5, min: 0, max: 5 }
endings:
  shore: Shell Collector
`;

export const LEARNING_MD = `## start
Mina points to the animal.
{spell: cat -> garden | tiles: t a c | distractors: m s | hint: Listen for /k/. | hint: Listen for /a/ in the middle. | reveal: Mina arranges the letters.}

## garden
Mina sets out some shells.
{math: 7 - 2 -> shore | objects: shells | hint: Take two away. | reveal: Mina counts the remaining shells.}

## shore
The path opens!
`;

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

export function combatBook(yaml = COMBAT_YAML, md = COMBAT_MD): BookDef {
  const out = compileFixture(yaml, md);
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
}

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
