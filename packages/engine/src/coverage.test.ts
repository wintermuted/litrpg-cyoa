import { describe, expect, it } from 'vitest';
import { checkCoverage } from './coverage';
import { newGame, submitLearningAnswer } from './engine';
import { applyStatus } from './statuses';
import {
  combatBook,
  compileFixture,
  COMBAT_MD,
  COMBAT_YAML,
  LEARNING_MD,
  LEARNING_YAML,
  SKILLS_YAML,
} from './testFixtures';

function book(yaml: string, md: string) {
  const result = compileFixture(yaml, md);
  if (!result.book) throw new Error(result.errors.join('\n'));
  return result.book;
}

describe('coverage checker', () => {
  it('reaches the kids book ending through both fresh and revealed learning interactions', () => {
    const adventure = book(LEARNING_YAML, LEARNING_MD);
    const start = newGame(adventure, 42);
    let revealed = start;
    for (let i = 0; i < 3; i++) revealed = submitLearningAnswer(adventure, revealed, 'mat');
    for (const state of [start, revealed]) {
      expect(checkCoverage(adventure, { starts: [state], maxDepth: 3 })).toMatchObject({
        reachedPassages: ['garden', 'shore', 'start'],
        reachedEndings: ['shore'],
        uncoveredEndings: [],
        softLocks: [],
        limited: false,
      });
    }
  });

  it('explores learned multi-effect skills when a normal attack cannot reach victory in time', () => {
    const fight = combatBook(
      COMBAT_YAML.replace('hp: 20, attack', 'hp: 17, attack') +
        SKILLS_YAML.replace(
          'effect: { kind: strike, attackBonus: 2, damageBonus: 3 }',
          'effects: [{ kind: heal, amount: 4 }, { kind: strike, attackBonus: 2, damageBonus: 3 }]',
        ) +
        '\nendings: { win: Victory }',
      COMBAT_MD,
    );
    const report = checkCoverage(fight, { seeds: [1], maxDepth: 1 });
    expect(report.reachedEndings).toContain('win');
  });

  it('explores heavy wind-ups even when health and other combat state have not changed', () => {
    const report = checkCoverage(
      book(
        `title: Heavy\nstart: arena\nstats: { hp: 20 }\nenemies:\n  guard: { hp: 100, attack: 0, damage: 1, abilities: [{ kind: heavy, every: 2, damageBonus: 20 }] }\nendings: { lost: Defeat }`,
        `## arena\n{combat: guard -> won | lost}\n## won\nWon.\n## lost\nLost.`,
      ),
      { seeds: [1], maxDepth: 3 },
    );
    expect(report.reachedEndings).toEqual(['lost']);
  });

  it('explores a companion heavy attack on its own cadence', () => {
    const fight = book(
      `title: Heavy group
start: arena
stats: { hp: 20 }
enemies:
  guard: { hp: 100, damage: 1, abilities: [{ kind: heavy, every: 2, damageBonus: 1 }] }
  captain: { hp: 100, damage: 1, abilities: [{ kind: heavy, every: 3, damageBonus: 20 }] }
endings: { lost: Defeat }`,
      `## arena\n{combat: guard + captain -> won | lost}\n## won\nWon.\n## lost\nLost.`,
    );
    expect(checkCoverage(fight, { seeds: [1], maxDepth: 3 }).reachedEndings).not.toContain('lost');
    expect(checkCoverage(fight, { seeds: [1], maxDepth: 4 }).reachedEndings).toContain('lost');
  });

  it('distinguishes status countdowns even when neither combatant can act', () => {
    const fight = book(
      `title: Stun\nstart: arena\nstats: { hp: 10 }\nenemies:\n  guard: { hp: 1 }\nendings: { won: Victory }`,
      `## arena\n{combat: guard -> won | lost}\n## won\nWon.\n## lost\nLost.`,
    );
    const state = newGame(fight, 1);
    if (!state.combat) throw new Error('Expected combat');
    for (const side of ['player', 'enemy'] as const)
      applyStatus(state.combat, side, { kind: 'stun', rounds: 2 });
    expect(checkCoverage(fight, { starts: [state], maxDepth: 3 }).reachedEndings).toContain('won');
  });

  it('explores a status item when normal attacks cannot win within the search depth', () => {
    const fight = book(
      `
title: Venom
start: arena
stats: { hp: 10 }
items:
  venom: { inflicts: { status: poison, rounds: 1, amount: 30 } }
inventory: { venom: 1 }
enemies: { guard: { hp: 30 } }
endings: { won: Victory }
`,
      `## arena\n{combat: guard -> won | lost}\n## won\nWon.\n## lost\nLost.`,
    );
    expect(checkCoverage(fight, { seeds: [1], maxDepth: 2 }).reachedEndings).toContain('won');
  });

  it('finds an exit that requires selling, buying and equipping shop-only gear', () => {
    const report = checkCoverage(
      book(
        `
title: Merchant gate
start: start
stats: { str: 0 }
items:
  gold: Gold
  trinket: Trinket
  glove: { name: Glove, equip: { str: 2 } }
inventory: { trinket: 1 }
merchants:
  trader:
    currency: gold
    inventory:
      trinket: { price: 2, buyBack: 2, stock: 0 }
      glove: { price: 2, stock: 1 }
endings: { win: Victory }
`,
        `
## start
{shop: trader}
[[Open -> win | req: str >= 2]]
## win
Done.
`,
      ),
      { maxStates: 100, seeds: [1] },
    );
    expect(report.reachedEndings).toEqual(['win']);
    expect(report.uncoveredChoices).toEqual([]);
    expect(report.softLocks).toEqual([]);
  });

  it('finds hidden and locked choices, unreachable endings and a reproducible trap', () => {
    const report = checkCoverage(
      book(
        `
title: Traps
start: start
flags: { open: false }
endings:
  win: Victory
  missing: Never
`,
        `
## start
[[Trap -> trap]]
[[Win -> win]]
[[Hidden -> missing | if: open]]
## trap
[[Exit -> win | req: open]]
## win
Done.
## missing
Never.
`,
      ),
    );
    expect(report.uncoveredEndings).toEqual(['missing']);
    expect(report.uncoveredChoices).toEqual([
      { passage: 'start', text: 'Hidden', target: 'missing' },
      { passage: 'trap', text: 'Exit', target: 'win' },
    ]);
    expect(report.softLocks).toEqual([
      { passage: 'trap', origin: undefined, seed: 1, moves: ['start: choice 0 Trap -> trap'] },
    ]);
    expect(report.limited).toBe(false);
  });

  it('explores every origin, gear, point allocations and real check outcomes', () => {
    const report = checkCoverage(
      book(
        `
title: Preparation
start: start
stats:
  str: { default: 0, max: 2 }
items:
  glove: { name: Glove, equip: { str: 2 } }
origins:
  equipped: { name: Equipped, description: Has gear, inventory: { glove: 1 } }
  learner: { name: Learner, description: Learns }
leveling: { thresholds: [0, 1], pointsPerLevel: 2 }
endings:
  win: Victory
  lose: Defeat
`,
        `
## start
{xp: +1}
[[Door -> door]]
## door
[[Open -> roll | req: str >= 2]]
## roll
{check: 1d6 > 3 -> win | lose}
## win
Done.
## lose
Done.
`,
      ),
      { maxStates: 1000 },
    );
    expect(report.reachedEndings).toEqual(['lose', 'win']);
    expect(report.uncoveredChoices).toEqual([]);
    expect(report.softLocks).toEqual([]);
  });

  it('marks bounded loops inconclusive and rejects invalid budgets', () => {
    const loop = book('title: Loop\nstart: start', '## start\n[[Again -> start]]');
    expect(checkCoverage(loop, { maxStates: 10 }).limited).toBe(true);
    expect(() => checkCoverage(loop, { maxStates: 0 })).toThrow('Coverage requires');
  });

  it('unlocks gear-only exits and keeps origin-exclusive choices separate', () => {
    const report = checkCoverage(
      book(
        `
title: Origins and gear
start: start
stats: { str: 0 }
items:
  glove: { name: Glove, equip: { str: 2 } }
origins:
  strong: { name: Strong, description: Has gear, inventory: { glove: 1 } }
  subtle: { name: Subtle, description: Has another exit }
endings: { win: Victory }
`,
        `
## start
[[Lift -> win | req: str >= 2]]
[[Sneak -> win | if: player.origin == "subtle"]]
## win
Done.
`,
      ),
    );
    expect(report.uncoveredChoices).toEqual([]);
    expect(report.uncoveredEndings).toEqual([]);
    expect(report.softLocks).toEqual([]);
  });

  it('plays combat through actual victory, defeat and flee moves', () => {
    const report = checkCoverage(combatBook(), { maxStates: 2000, maxDepth: 30 });
    expect(report.reachedPassages).toEqual(['escape', 'fight', 'lose', 'win']);
    expect(report.softLocks).toEqual([]);
  });

  it('does not call gear-activated combat a soft-lock', () => {
    const report = checkCoverage(
      book(
        `
title: Armed encounter
start: start
stats:
  hp: { default: 10, min: 0 }
  str: 0
  dex: 0
items:
  sword: { name: Sword, equip: { str: 5 } }
inventory: { sword: 1 }
enemies:
  rat: { name: Rat, hp: 1, attack: 0, defense: 1, damage: 1 }
`,
        `
## start
{if: str >= 5}
{combat: rat -> win | lose}
{/if}
## win
Done.
## lose
Done.
`,
      ),
      { maxStates: 50 },
    );
    expect(report.softLocks).toEqual([]);
    expect(report.reachedPassages).toContain('win');
  });

  it('does not force an impossible check branch or confuse a hidden exit with an ending', () => {
    const report = checkCoverage(
      book(
        `
title: Hidden trap
start: start
endings: { win: Victory }
`,
        `
## start
{check: 1d6 > 6 -> win | trap}
## trap
[[Exit -> win | if: false]]
## win
Done.
`,
      ),
    );
    expect(report.reachedEndings).toEqual([]);
    expect(report.uncoveredEndings).toEqual(['win']);
    expect(report.softLocks[0]?.passage).toBe('trap');
  });
});
