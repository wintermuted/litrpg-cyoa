import { describe, expect, it } from 'vitest';
import {
  applyStatus,
  checkSave,
  clearStatus,
  combatAction,
  compileBestiary,
  compileBook,
  consumeItem,
  createRng,
  formatEnemyDamage,
  MAX_ENEMY_LEVEL,
  newGame,
  scaleEnemy,
  scaleStoryEnemy,
} from './index';
import { logEntries, thrownMessage } from './testFixtures';

const yaml = `
enemies:
  goblin:
    name: Goblin
    hp: 8
    attack: 2
    defense: 11
    damage: 2
    fleeDc: 10
    growth: { hp: 3, attack: 1, defense: 1, damage: 2 }
`;
const { stockEnemies, errors } = compileBestiary(yaml);

function story(enemy: string, templates = stockEnemies, extra = '') {
  return compileBook(
    'test',
    `title: Test\nstart: arena\n${extra}stats: { hp: { default: 20, min: 0, max: 20 } }\nenemies:\n  guard: ${enemy}`,
    [
      {
        file: 'story.md',
        text: '## arena\n{combat: guard -> end | lost}\n## end\nDone.\n## lost\nLost.',
      },
    ],
    templates,
  );
}

describe('combat status items', () => {
  const itemStory = (items: string, inventory = '') =>
    story('{ name: Guard, hp: 10 }', stockEnemies, `items:\n${items}\n${inventory}`);

  it.each([
    ['cures: []', 'cures must be'],
    ['cures: [poison, poison]', 'cures must be'],
    ['cures: [frozen]', 'cures must be'],
    ['inflicts: { status: frozen, rounds: 1 }', 'inflicts.status'],
    ['inflicts: { status: stun, rounds: 0 }', 'inflicts.rounds'],
    ['inflicts: { status: poison, rounds: 2 }', 'inflicts.amount'],
    ['inflicts: { status: stun, rounds: 1, amount: 1 }', "unknown field 'amount'"],
    ['inflicts: { status: stun, rounds: 1, chance: 1 }', "unknown field 'chance'"],
    ['inflicts: { status: regen, rounds: 1, amount: 1 }', 'inflicts.status'],
    ['cures: [strengthened]', 'cures must be'],
    ['buffs: []', 'buffs must be a mapping'],
    ['buffs: { status: poison, rounds: 1, amount: 1 }', 'buffs.status'],
    ['buffs: { status: regen, rounds: 0, amount: 1 }', 'buffs.rounds'],
    ['buffs: { status: regen, rounds: 2, amount: 1.5 }', 'buffs.amount'],
    ['buffs: { status: fortified, rounds: 1, amount: 1, target: enemy }', "unknown field 'target'"],
  ])('rejects invalid item effects: %s', (effect, message) => {
    const { book, errors } = itemStory(`  item: { ${effect} }`);
    expect(book).toBeUndefined();
    expect(errors.join('\n')).toContain(message);
  });

  it('cures before the damage tick and spends only one copy for combined effects', () => {
    const { book, errors } = itemStory(
      '  antidote: { cures: [poison] }\n  tonic: { heal: 4, cures: all }',
      'inventory: { antidote: 1, tonic: 1 }\n',
    );
    if (!book) throw new Error(errors.join('\n'));
    const start = newGame(book, 1);
    if (!start.combat) throw new Error('Expected combat');
    const antidote = { kind: 'item', item: 'antidote' } as const;
    expect(thrownMessage(() => combatAction(book, start, antidote)).params).toEqual({
      reason: { key: 'item.noStatusToCure' },
    });
    start.stats.hp = 5;
    applyStatus(start.combat, 'player', { kind: 'poison', rounds: 1, amount: 9 });
    applyStatus(start.combat, 'player', { kind: 'bleed', rounds: 3, amount: 2 });
    const next = combatAction(book, start, antidote, 'min');
    expect(next.stats.hp).toBe(3);
    expect(next.inventory.antidote).toBe(0);
    expect(next.combat?.statuses?.player).toEqual([{ kind: 'bleed', rounds: 2, amount: 2 }]);
    expect(start.inventory.antidote).toBe(1);
    expect(start.combat.statuses?.player).toHaveLength(2);

    if (!next.combat) throw new Error('Expected combat');
    applyStatus(next.combat, 'player', { kind: 'stun', rounds: 2 });
    const restored = combatAction(book, next, { kind: 'item', item: 'tonic' }, 'min');
    expect(restored.stats.hp).toBe(7);
    expect(restored.inventory.tonic).toBe(0);
    expect(restored.combat?.statuses?.player).toEqual([]);
  });

  it('guarantees infliction without an extra roll and starts it the next round', () => {
    const { book, errors } = itemStory(
      '  venom: { inflicts: { status: poison, rounds: 2, amount: 3 } }',
      'inventory: { venom: 1 }\n',
    );
    if (!book) throw new Error(errors.join('\n'));
    const start = newGame(book, 19);
    const venom = { kind: 'item', item: 'venom' } as const;
    const applied = combatAction(book, start, venom);
    expect(applied).toEqual(combatAction(book, start, venom));
    expect(applied.rng).toBe(combatAction(book, start, { kind: 'defend' }).rng);
    const round = combatAction(book, start, venom, 'min');
    expect(round.inventory.venom).toBe(0);
    expect(round.combat).toMatchObject({
      hp: 10,
      statuses: { enemy: [{ kind: 'poison', rounds: 2, amount: 3 }] },
    });
    expect(combatAction(book, round, { kind: 'defend' }, 'min').combat?.hp).toBe(7);
    if (!start.combat) throw new Error('Expected combat');
    applyStatus(start.combat, 'player', { kind: 'stun', rounds: 1 });
    expect(thrownMessage(() => combatAction(book, start, venom, 'min')).params).toEqual({
      reason: { key: 'item.stunned' },
    });
  });

  it('only uses the healing part of combined items outside combat', () => {
    const { book, errors } = itemStory(
      '  antidote: { cures: all }\n  tonic: { heal: 4, cures: all }',
      'inventory: { antidote: 1, tonic: 1 }\n',
    );
    if (!book) throw new Error(errors.join('\n'));
    const state = newGame(book, 1);
    delete state.combat;
    state.stats.hp = 5;
    expect(() => consumeItem(book, state, 'antidote')).toThrow('not available');
    expect(consumeItem(book, state, 'tonic')).toMatchObject({
      stats: { hp: 9 },
      inventory: { tonic: 0, antidote: 1 },
    });
  });

  it('applies attack and defense buffs from the next round, through their final tick', () => {
    const { book, errors } = story(
      '{ name: Guard, hp: 20, attack: 7, defense: 5, damage: 1 }',
      stockEnemies,
      `items:
    tonic: { buffs: { status: strengthened, rounds: 2, amount: 3 } }
    ward: { buffs: { status: fortified, rounds: 1, amount: 2 } }
inventory: { tonic: 1, ward: 1 }
`,
    );
    if (!book) throw new Error(errors.join('\n'));
    const start = newGame(book, 19);
    const tonic = { kind: 'item', item: 'tonic' } as const;
    expect(combatAction(book, start, tonic).rng).toBe(
      combatAction(book, start, { kind: 'defend' }).rng,
    );
    const empowered = combatAction(book, start, tonic, 4);
    const warded = combatAction(book, empowered, { kind: 'item', item: 'ward' }, 4);
    expect(warded.stats.hp).toBe(18);
    expect(warded.inventory).toMatchObject({ tonic: 0, ward: 0 });
    if (!warded.combat) throw new Error('Expected combat');
    applyStatus(warded.combat, 'player', { kind: 'strengthened', rounds: 1, amount: 1 });
    applyStatus(warded.combat, 'player', { kind: 'weakened', rounds: 1, amount: 2 });
    const restored = checkSave(book, JSON.parse(JSON.stringify(warded)));
    if (!restored.ok) throw new Error(restored.reason.key);
    const attack = { kind: 'attack' } as const;
    const next = combatAction(book, restored.state, attack, 4);
    expect(next).toEqual(combatAction(book, warded, attack, 4));
    expect(next.combat?.log.slice(-2)).toEqual([
      { round: 3, key: 'log.playerHit', params: { hit: 5, defense: 5, damage: 5 } },
      { round: 3, key: 'log.enemyMiss', params: { name: 'Guard', hit: 11, defense: 12 } },
    ]);
    expect(next.combat?.statuses?.player).toEqual([]);
  });

  it('regenerates after damage without reviving and is not removed by cures: all', () => {
    const { book, errors } = itemStory(
      '  salve: { buffs: { status: regen, rounds: 2, amount: 5 } }\n  antidote: { cures: all }',
      'inventory: { salve: 1, antidote: 1 }\n',
    );
    if (!book) throw new Error(errors.join('\n'));
    const start = newGame(book, 1);
    start.stats.hp = 18;
    const active = combatAction(book, start, { kind: 'item', item: 'salve' }, 'min');
    expect(active.stats.hp).toBe(18);
    if (!active.combat) throw new Error('Expected combat');
    applyStatus(active.combat, 'player', { kind: 'poison', rounds: 2, amount: 2 });
    const next = combatAction(book, active, { kind: 'defend' }, 'min');
    expect(next.stats.hp).toBe(20);
    expect(next.combat?.log.slice(-4, -2)).toEqual([
      { round: 2, key: 'log.playerPoisonDamage', params: { damage: 2 } },
      { round: 2, key: 'log.regen', params: { status: 'regen', amount: 4 } },
    ]);
    next.stats.hp = 2;
    expect(combatAction(book, next, { kind: 'defend' }, 'min').scene.passageId).toBe('lost');
    const cured = combatAction(book, next, { kind: 'item', item: 'antidote' }, 'min');
    expect(cured.stats.hp).toBe(7);
    expect(cured.combat?.statuses?.player).toEqual([]);
  });
});

describe('stock enemies', () => {
  it('resolves reusable level-1 stats and grows each configured stat without changing the template', () => {
    expect(errors).toEqual([]);
    const stock = stockEnemies[0];
    expect(scaleEnemy(stock, 1)).toMatchObject({
      hp: 8,
      attack: 2,
      defense: 11,
      damage: 2,
      fleeDc: 10,
    });
    expect(scaleEnemy(stock, 3)).toEqual({
      id: 'goblin',
      name: 'Goblin',
      level: 3,
      hp: 14,
      attack: 4,
      defense: 13,
      damage: 6,
      fleeDc: 10,
    });
    expect(scaleEnemy(stock, 1).hp).toBe(8);
  });

  it('uses the fixed authored level in combat, independently of player level', () => {
    const { book, errors: bookErrors } = story('{ stock: goblin, level: 3, name: Gate guard }');
    expect(bookErrors).toEqual([]);
    if (!book) throw new Error('Expected compiled book');
    const state = newGame(book, 1, undefined, (player) => {
      player.level = 8;
    });
    expect(state.combat?.hp).toBe(14);
    const next = combatAction(book, state, { kind: 'defend' }, 'max');
    const rng = createRng(state.rng, 'max');
    rng.int(1, 20);
    expect(next.rng).toBe(rng.seed);
    expect(next.stats.hp).toBe(8);
    expect(next.combat?.log.at(-1)).toEqual({
      round: 1,
      key: 'log.enemyCritical',
      params: { name: 'Gate guard', hit: 24, defense: 15, damage: 12 },
    });
    expect(story('{ stock: goblin }').book?.enemies[0]).toMatchObject({ hp: 8, level: 1 });
    expect(story('{ hp: 5 }').book?.enemies[0]).not.toHaveProperty('level');
  });

  it('adds stock growth to the dice modifier without mutating the template', () => {
    const result = compileBestiary(yaml.replace('damage: 2\n', 'damage: 2d4-1\n'));
    expect(result.errors).toEqual([]);
    const stock = result.stockEnemies[0];
    expect(formatEnemyDamage(scaleEnemy(stock, 2).damage)).toBe('2d4+1');
    expect(formatEnemyDamage(scaleEnemy(stock, 1).damage)).toBe('2d4-1');
    expect(
      story('{ stock: goblin, level: 3 }', result.stockEnemies).book?.enemies[0].damage,
    ).toEqual({ count: 2, sides: 4, modifier: 3 });
  });

  it('rescales a story reference from the template while retaining story fields', () => {
    const [stock] = compileBestiary(yaml.replace('damage: 2\n', 'damage: 2d4-1\n')).stockEnemies;
    const { book, errors } = story(
      '{ stock: goblin, level: 3, name: Gate guard, portrait: guard.png, xp: 3 }',
      [stock],
      'leveling: { thresholds: [0, 10], pointsPerLevel: 1 }\n',
    );
    expect(errors).toEqual([]);
    if (!book) throw new Error('Expected compiled book');
    const enemy = {
      ...book.enemies[0],
      weak: ['fire'] as const,
      abilities: [{ kind: 'heal', below: 0.5, amount: 1 }] as const,
    };
    const authored = { ...enemy, weak: [...enemy.weak], abilities: [...enemy.abilities] };
    expect(scaleStoryEnemy(authored, stock, 3)).toBe(authored);
    expect(scaleStoryEnemy(authored, stock, 2)).toEqual({
      ...authored,
      level: 2,
      hp: 11,
      attack: 3,
      defense: 12,
      damage: { count: 2, sides: 4, modifier: 1 },
    });
    expect(authored).toMatchObject({
      id: 'guard',
      stockId: 'goblin',
      portrait: 'guard.png',
      xp: 3,
      level: 3,
      hp: 14,
    });
  });

  it('rejects growth that would make the highest possible damage unsafe', () => {
    const result = compileBestiary(yaml.replace('damage: 2\n', 'damage: 1d8+9007199254740983\n'));
    expect(result.errors).toEqual([
      "Enemy 'goblin' damage exceeds the safe integer range at level 10",
    ]);
    expect(result.stockEnemies).toEqual([]);
  });

  it.each([
    ['{ stock: missing, level: 2 }', /unknown stock enemy/],
    ['{ stock: goblin, level: 11 }', /level must be/],
    ['{ stock: goblin, level: 1.5 }', /level must be/],
    ['{ stock: goblin, hp: 20 }', /does not support 'hp'/],
  ])('rejects invalid book references %s', (input, message) => {
    expect(story(input).errors.join('\n')).toMatch(message);
  });

  it.each([
    ['hp: -1', /growth.hp must be/],
    ['unknown: 1', /unknown growth stat/],
    ['hp: 9007199254740991', /exceeds the safe integer range/],
  ])('rejects invalid growth %s', (growth, message) => {
    const result = compileBestiary(
      `enemies:\n  goblin: { name: Goblin, hp: 8, growth: { ${growth} } }`,
    );
    expect(result.errors.join('\n')).toMatch(message);
    expect(result.stockEnemies).toEqual([]);
  });
});

describe('elemental affinities', () => {
  it('keeps affinities through stock growth and validates them in both sources', () => {
    const elemental = compileBestiary(
      yaml.replace('    growth:', '    weak: [fire]\n    resist: [frost, poison]\n    growth:'),
    );
    expect(elemental.errors).toEqual([]);
    const affinities = { weak: ['fire'], resist: ['frost', 'poison'] };
    expect(scaleEnemy(elemental.stockEnemies[0], MAX_ENEMY_LEVEL)).toMatchObject(affinities);
    expect(
      story('{ stock: goblin, level: 4 }', elemental.stockEnemies).book?.enemies[0],
    ).toMatchObject(affinities);
    expect(story('{ stock: goblin, weak: [frost] }').errors.join('\n')).toMatch(
      /does not support 'weak'/,
    );
    for (const [fields, message] of [
      ['weak: [ice]', /weak must be a nonempty list of distinct elements/],
      ['resist: []', /resist must be/],
      ['immune: [fire, fire]', /immune must be/],
      ['weak: fire', /weak must be/],
      ['weak: [fire], immune: [fire]', /lists 'fire' in more than one/],
    ]) {
      expect(story(`{ hp: 8, ${fields} }`).errors.join('\n')).toMatch(message);
      const stock = compileBestiary(`enemies:\n  goblin: { name: Goblin, hp: 8, ${fields} }`);
      expect(stock.stockEnemies).toEqual([]);
      expect(stock.errors.join('\n')).toMatch(message);
    }
  });

  it('accepts gear and strike elements and rejects unknown or non-gear elements', () => {
    const elementBook = (item: string, effect = '{ kind: strike, element: lightning }') =>
      compileBook(
        'test',
        `title: Test\nstart: arena\nstats: { hp: { default: 20, min: 0, max: 20 }, str: 1 }\nitems:\n  brand: ${item}\nskills:\n  zap: { name: Zap, description: Shock., effect: ${effect} }\nenemies:\n  guard: { hp: 8 }`,
        [{ file: 'story.md', text: '## arena\n{combat: guard -> end | end}\n## end\nDone.' }],
        stockEnemies,
      );
    const valid = elementBook('{ name: Brand, equip: { str: 1 }, element: fire }');
    expect(valid.errors).toEqual([]);
    expect(valid.book?.items[0].element).toBe('fire');
    expect(valid.book?.skills?.[0].effect).toEqual({
      kind: 'strike',
      attackBonus: 0,
      damageBonus: 0,
      element: 'lightning',
    });
    for (const [item, effect, message] of [
      ['{ name: Brand, element: fire }', undefined, /element requires equip/],
      ['{ name: Brand, equip: { str: 1 }, element: ice }', undefined, /element must be one of/],
      ['Brand', '{ kind: strike, element: ice }', /effect\.element must be one of/],
      ['Brand', '{ kind: strike }', /at least one positive unless it sets an element/],
      [
        'Brand',
        '{ kind: buff, status: regen, rounds: 1, amount: 1, element: fire }',
        /unknown field 'element'/,
      ],
    ] as const)
      expect(elementBook(item, effect).errors.join('\n')).toMatch(message);
  });
});
describe('enemy abilities', () => {
  it.each([
    ['heavy', /abilities must be a list/],
    ['[{ kind: unknown }]', /must have kind/],
    ['[{ kind: heavy, every: 1, damageBonus: 0 }]', /\.every must/],
    ['[{ kind: enrage, below: 1, attackBonus: 2, damageBonus: 1 }]', /\.below must/],
    ['[{ kind: enrage, below: 0.5, attackBonus: 0, damageBonus: 0 }]', /must increase/],
    ['[{ kind: heal, below: 0.5, amount: 1.2 }]', /\.amount must/],
    ['[{ kind: flee, below: 0.4, typo: 1 }]', /unknown field 'typo'/],
    ['[{ kind: flee, below: 0.4 }, { kind: flee, below: 0.3 }]', /duplicates ability 'flee'/],
    ['[{ kind: heavy, every: 2, damageBonus: 9007199254740991 }]', /safe integer range/],
    ['[{ kind: inflict, status: sleep, chance: 1, rounds: 1 }]', /\.status must/],
    [
      '[{ kind: inflict, status: stun, chance: 1, rounds: 1, amount: 1 }]',
      /unknown field 'amount'/,
    ],
    ['[{ kind: inflict, status: stun, chance: 1.2, rounds: 1 }]', /\.chance must/],
    ['[{ kind: inflict, status: poison, chance: 1, rounds: 0 }]', /\.rounds must/],
    ['[{ kind: inflict, status: bleed, chance: 1, rounds: 2 }]', /\.amount must/],
  ])('rejects invalid abilities in both sources: %s', (abilities, message) => {
    const inline = story(`{ hp: 8, abilities: ${abilities} }`);
    const stock = compileBestiary(
      `enemies:\n  goblin: { name: Goblin, hp: 8, abilities: ${abilities} }`,
    );
    expect(inline.book).toBeUndefined();
    expect(inline.errors.join('\n')).toMatch(message);
    expect(stock.stockEnemies).toEqual([]);
    expect(stock.errors.join('\n')).toMatch(message);
  });

  it('applies a seeded on-hit status for the next round and restores it without rolling again', () => {
    const { book } = story(
      '{ hp: 20, attack: 20, damage: 1, abilities: [{ kind: inflict, status: poison, chance: 0.5, rounds: 2, amount: 3 }] }',
    );
    if (!book) throw new Error('Expected compiled book');
    const start = newGame(book, 1);
    const defend = { kind: 'defend' } as const;
    const hit = combatAction(book, start, defend, 'max');
    expect(hit.stats.hp).toBe(18);
    expect(hit.combat?.statuses?.player).toEqual([{ kind: 'poison', rounds: 2, amount: 3 }]);
    expect(combatAction(book, start, defend, 'min').combat?.statuses?.player).toEqual([]);
    const restored = checkSave(book, JSON.parse(JSON.stringify(hit)));
    if (!restored.ok) throw new Error(restored.reason.key);
    expect(combatAction(book, restored.state, defend)).toEqual(combatAction(book, hit, defend));
    const tick = combatAction(book, hit, defend, 'min');
    expect(tick.stats.hp).toBe(15);
    expect(tick.combat?.statuses?.player[0].rounds).toBe(1);
    expect(combatAction(book, tick, defend, 'min').combat?.statuses?.player).toEqual([]);
    expect(
      checkSave(book, {
        ...hit,
        combat: {
          ...hit.combat,
          statuses: { player: [], enemy: [{ kind: 'bleed', rounds: 0, amount: 1 }] },
        },
      }),
    ).toMatchObject({ ok: false, reason: { key: 'save.combatStatus' } });
  });

  it('routes lethal round-opening damage before either action and gives simultaneous lethals to defeat', () => {
    const { book } = story(
      '{ hp: 5, xp: 3, abilities: [{ kind: heal, below: 0.5, amount: 5 }] }',
      stockEnemies,
      'leveling: { thresholds: [0, 10], pointsPerLevel: 1 }\n',
    );
    if (!book) throw new Error('Expected compiled book');
    const state = newGame(book, 3);
    if (!state.combat) throw new Error('Expected combat');
    applyStatus(state.combat, 'enemy', { kind: 'bleed', rounds: 1, amount: 5 });
    const won = combatAction(book, state, { kind: 'defend' });
    expect(won).toMatchObject({ scene: { passageId: 'end' }, xp: 3, rng: state.rng });
    expect(won.combat).toBeUndefined();
    expect(logEntries(won.scene.combatLog).map(({ key }) => key)).not.toContain('log.enemyHealed');
    applyStatus(state.combat, 'player', { kind: 'poison', rounds: 1, amount: 20 });
    const lost = combatAction(book, state, { kind: 'attack' });
    expect(lost).toMatchObject({ scene: { passageId: 'lost' }, xp: 0, rng: state.rng });
    expect(lost.combat).toBeUndefined();
  });

  it('refreshes without stacking, skips both stunned actions, and penalizes the last weakened attack', () => {
    const { book } = story('{ hp: 30, attack: 20, damage: 4 }');
    if (!book) throw new Error('Expected compiled book');
    const state = newGame(book, 2);
    if (!state.combat) throw new Error('Expected combat');
    applyStatus(state.combat, 'player', { kind: 'stun', rounds: 1 });
    applyStatus(state.combat, 'enemy', { kind: 'stun', rounds: 1 });
    applyStatus(state.combat, 'enemy', { kind: 'weakened', rounds: 2, amount: 3 });
    applyStatus(state.combat, 'enemy', { kind: 'weakened', rounds: 1, amount: 7 });
    expect(clearStatus(state.combat, 'enemy', 'poison')).toBe(false);
    expect(state.combat.statuses?.enemy[1]).toEqual({ kind: 'weakened', rounds: 2, amount: 7 });
    const skipped = combatAction(book, state, { kind: 'defend' }, 'max');
    expect(skipped.rng).toBe(state.rng);
    expect(skipped.combat?.log.slice(1)).toEqual([
      { round: 1, key: 'log.playerStunned' },
      { round: 1, key: 'log.enemyStunned', params: { name: 'guard' } },
    ]);
    const weakened = combatAction(book, skipped, { kind: 'defend' }, 'max');
    expect(weakened.stats.hp).toBe(19);
    expect(weakened.combat?.log.at(-1)).toMatchObject({ params: { hit: 33, defense: 15 } });
    expect(weakened.combat?.statuses?.enemy).toEqual([]);
    expect(clearStatus(state.combat, 'enemy', 'weakened')).toBe(true);
  });

  it('inherits unscaled ability values and uses scaled HP for thresholds', () => {
    const result = compileBestiary(
      yaml.replace(
        '    growth:',
        '    abilities: [{ kind: heal, below: 0.5, amount: 2 }]\n    growth:',
      ),
    );
    expect(result.errors).toEqual([]);
    const { book } = story('{ stock: goblin, level: 3 }', result.stockEnemies);
    if (!book) throw new Error('Expected compiled book');
    const state = newGame(book, 1);
    const next = combatAction(book, state, { kind: 'attack' }, 'max');
    expect(next.combat).toMatchObject({ hp: 4, enemyAbilityState: { healed: true } });
    expect(next.stats.hp).toBe(20);
  });

  it('telegraphs without rolling, preserves the pending attack in saves, and lets Defend block it', () => {
    const { book } = story(
      '{ hp: 40, attack: 2, defense: 40, damage: 2, abilities: [{ kind: heavy, every: 2, damageBonus: 4 }] }',
    );
    if (!book) throw new Error('Expected compiled book');
    const defend = { kind: 'defend' } as const;
    const start = newGame(book, 23);
    const legacy = checkSave(book, { ...start, combat: { ...start.combat, statuses: undefined } });
    if (!legacy.ok) throw new Error(legacy.reason.key);
    expect(legacy.state.combat?.statuses).toEqual({ player: [], enemy: [] });
    const first = combatAction(book, legacy.state, defend, 'min');
    const pending = combatAction(book, first, defend, 12);
    expect(pending.rng).toBe(first.rng);
    expect(pending.combat).toMatchObject({ round: 2, enemyAbilityState: { windingUp: true } });
    expect(pending.combat?.log.at(-1)).toEqual({
      round: 2,
      key: 'log.enemyWindsUp',
      params: { name: 'guard' },
    });
    const restored = checkSave(book, JSON.parse(JSON.stringify(pending)));
    if (!restored.ok) throw new Error(restored.reason.key);
    expect(combatAction(book, restored.state, defend)).toEqual(combatAction(book, pending, defend));
    const blocked = combatAction(book, restored.state, defend, 12);
    expect(blocked.stats.hp).toBe(20);
    expect(blocked.combat?.log.at(-1)).toMatchObject({
      key: 'log.enemyMiss',
      params: { hit: 14, defense: 15 },
    });
    expect(blocked.combat?.enemyAbilityState?.windingUp).toBeUndefined();
    expect(combatAction(book, pending, { kind: 'attack' }, 12).stats.hp).toBe(14);
    expect(combatAction(book, pending, defend, 'max').stats.hp).toBe(12);
    expect(
      checkSave(book, {
        ...pending,
        combat: { ...pending.combat, enemyAbilityState: { windingUp: 'yes' } },
      }),
    ).toMatchObject({ ok: false });
  });

  it('does not trigger at the exact threshold, clamps one heal, and keeps enrage after healing', () => {
    const { book } = story(
      '{ hp: 12, defense: 1, damage: 2, abilities: [{ kind: heal, below: 0.5, amount: 20 }, { kind: enrage, below: 0.5, attackBonus: 1, damageBonus: 2 }] }',
    );
    if (!book) throw new Error('Expected compiled book');
    const attack = { kind: 'attack' } as const;
    const half = combatAction(book, newGame(book, 1), attack, 6);
    expect(half.combat?.hp).toBe(6);
    expect(half.combat?.enemyAbilityState).toBeUndefined();
    const healed = combatAction(book, half, attack, 2);
    expect(healed.combat).toMatchObject({
      hp: 12,
      enemyAbilityState: { healed: true, enraged: true },
    });
    expect(healed.combat?.log.at(-1)).toMatchObject({
      key: 'log.enemyHealed',
      params: { amount: 8 },
    });
    const enraged = combatAction(book, healed, { kind: 'defend' }, 14);
    expect(enraged.stats.hp).toBe(16);
    const lowAgain = combatAction(book, combatAction(book, enraged, attack, 6), attack, 2);
    expect(lowAgain.combat?.hp).toBe(4);
    expect(
      logEntries(lowAgain.combat?.log).filter(({ key }) => key === 'log.enemyHealed'),
    ).toHaveLength(1);
  });

  it('routes retreat to victory instead of healing or rolling an attack', () => {
    const { book } = story(
      '{ hp: 18, abilities: [{ kind: heal, below: 0.5, amount: 10 }, { kind: flee, below: 0.5 }] }',
    );
    if (!book) throw new Error('Expected compiled book');
    const start = newGame(book, 1);
    const next = combatAction(book, start, { kind: 'attack' }, 'max');
    expect(next.scene.passageId).toBe('end');
    expect(next.stats.hp).toBe(20);
    expect(next.scene.combatLog?.at(-1)).toEqual({
      round: 1,
      key: 'log.enemyRetreated',
      params: { name: 'guard' },
    });
    expect(next.journal.at(-1)?.message).toEqual({
      key: 'journal.enemyFled',
      params: { name: 'guard' },
    });
    expect(next.combat).toBeUndefined();
  });
});

describe('enemy damage dice', () => {
  it.each([
    ['0', /positive whole number or dice expression/],
    ['1.5', /positive whole number or dice expression/],
    ['1d8+1d4', /positive whole number or dice expression/],
    ['1d8+str', /positive whole number or dice expression/],
    ['0d8', /1 to 100 dice/],
    ['101d8', /1 to 100 dice/],
    ['1d1', /2 to 1000 sides/],
    ['1d1001', /2 to 1000 sides/],
    ['2d4-2', /must roll at least 1/],
    ['1d8+9007199254740984', /safe integer range/],
  ])('rejects invalid damage %s in inline and stock enemies', (damage, message) => {
    const inline = story(`{ hp: 8, damage: ${damage} }`);
    const stock = compileBestiary(yaml.replace('damage: 2\n', `damage: ${damage}\n`));
    expect(inline.book).toBeUndefined();
    expect(inline.errors.join('\n')).toMatch(message);
    expect(stock.stockEnemies).toEqual([]);
    expect(stock.errors.join('\n')).toMatch(message);
  });

  it('rolls only on a hit and persists exactly the seeded rolls across save and replay', () => {
    const { book } = story('{ hp: 8, attack: 14, damage: 2d4-1 }');
    if (!book) throw new Error('Expected compiled book');
    const action = { kind: 'defend' } as const;
    const state = newGame(book, 23);
    const rng = createRng(state.rng);
    const attack = rng.int(1, 20) + 14;
    const damage = rng.int(1, 4) + rng.int(1, 4) - 1;
    const next = combatAction(book, state, action);
    expect(next.stats.hp).toBe(20 - damage);
    expect(next.rng).toBe(rng.seed);
    expect(next.combat?.log.at(-1)).toEqual({
      round: 1,
      key: 'log.enemyHit',
      params: { name: 'guard', hit: attack, defense: 15, damage },
    });
    const restored = checkSave(book, JSON.parse(JSON.stringify(state)));
    if (!restored.ok) throw new Error(restored.reason.key);
    expect(combatAction(book, restored.state, action)).toEqual(next);
    // Forced 'min' is a fumble; forced 'max' crits and rolls 4d4-1.
    expect(combatAction(book, state, action, 'min').stats.hp).toBe(20);
    expect(combatAction(book, state, action, 'max').stats.hp).toBe(5);
    expect(combatAction(book, state, action, 3).stats.hp).toBe(15);
    expect(() => combatAction(book, state, action, 5)).toThrow('between 1 and 4');
    expect(state.stats.hp).toBe(20);

    const miss = story('{ hp: 8, damage: 2d4-1 }').book;
    if (!miss) throw new Error('Expected compiled book');
    const missState = newGame(miss, 23);
    const missRng = createRng(missState.rng);
    missRng.int(1, 20);
    const missed = combatAction(miss, missState, action, 5);
    expect(missed.stats.hp).toBe(20);
    expect(missed.rng).toBe(missRng.seed);
  });
});
