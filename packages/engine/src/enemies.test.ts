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
  knownSkills,
  newGame,
  scaleEnemy,
  skillCooldownLeft,
  skillUnavailableReason,
  skillUsesLeft,
} from './index';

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
    expect(() => combatAction(book, start, antidote)).toThrow('No matching status to cure');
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
    expect(() => combatAction(book, start, venom, 'min')).toThrow('Stunned');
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
    if (!restored.ok) throw new Error(restored.reason);
    const attack = { kind: 'attack' } as const;
    const next = combatAction(book, restored.state, attack, 4);
    expect(next).toEqual(combatAction(book, warded, attack, 4));
    expect(next.combat?.log.slice(-2)).toEqual([
      'Round 3: Attack 5 vs 5: dealt 5 damage.',
      'Round 3: Guard attack 11 vs 12: missed.',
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
      'Round 2: Status: You take 2 poison damage.',
      'Round 2: Status: Regeneration restored 4 health.',
    ]);
    next.stats.hp = 2;
    expect(combatAction(book, next, { kind: 'defend' }, 'min').scene.passageId).toBe('lost');
    const cured = combatAction(book, next, { kind: 'item', item: 'antidote' }, 'min');
    expect(cured.stats.hp).toBe(7);
    expect(cured.combat?.statuses?.player).toEqual([]);
  });
});

describe('player skills', () => {
  const skillStory = (skills: string, extra = '') =>
    story(
      '{ name: Guard, hp: 20, attack: 0, defense: 9, damage: 1 }',
      stockEnemies,
      `${extra}skills:\n${skills}\n`,
    );
  const defend = { kind: 'defend' } as const;

  it.each([
    ['3', "Skill 'bad' must be a mapping"],
    ['{ name: Bad }', 'needs at least one effect'],
    ['{ heal: 0 }', 'heal must be a positive whole number'],
    ['{ strike: true, cooldown: 0 }', 'cooldown must be a positive whole number'],
    ['{ strike: true, uses: 1.5 }', 'uses must be a positive whole number'],
    ['{ strike: { accuracy: -1 } }', 'strike.accuracy must be a non-negative whole number'],
    ['{ strike: { accuracy: null } }', 'strike.accuracy must be a non-negative whole number'],
    ['{ strike: { damage: null } }', 'strike.damage must be a non-negative whole number'],
    ['{ strike: { speed: 1 } }', "strike has unknown field 'speed'"],
    ['{ strike: 2 }', 'strike must be true or a mapping'],
    ['{ strike: true, target: enemy }', "unknown field 'target'"],
    ['{ strike: true, origins: [ghost] }', "unknown origin 'ghost'"],
    ['{ strike: true, origins: [] }', 'origins must be a nonempty list'],
    ['{ strike: true, level: 2 }', 'level above 1 requires leveling settings'],
    ['{ inflicts: { status: regen, rounds: 1, amount: 1 } }', "Skill 'bad' inflicts.status"],
    ['{ buffs: { status: poison, rounds: 1, amount: 1 } }', "Skill 'bad' buffs.status"],
  ])('rejects invalid skill definitions: %s', (def, message) => {
    const { book, errors } = skillStory(`  bad: ${def}`);
    expect(book).toBeUndefined();
    expect(errors.join('\n')).toContain(message);
  });

  it.each(['__proto__', 'constructor', 'prototype'])('rejects the skill id %s', (id) => {
    const { book, errors } = skillStory(`  ${id}: { strike: true }`);
    expect(book).toBeUndefined();
    expect(errors.join('\n')).toContain(`Invalid skill id '${id}'`);
  });

  it('grants skills by origin and level and rejects unknown or unlearned skills', () => {
    const { book, errors } = skillStory(
      '  bash: { origins: [brute], strike: true }\n  second_wind: { level: 2, heal: 3 }',
      'leveling: { thresholds: [0, 10], pointsPerLevel: 1 }\norigins:\n  brute: { name: Brute, description: Big. }\n',
    );
    if (!book) throw new Error(errors.join('\n'));
    const ids = (state: ReturnType<typeof newGame>) => knownSkills(book, state).map((s) => s.id);
    const plain = newGame(book, 1);
    expect(ids(plain)).toEqual([]);
    expect(() => combatAction(book, plain, { kind: 'skill', skill: 'bash' })).toThrow(
      'Not learned',
    );
    expect(() => combatAction(book, plain, { kind: 'skill', skill: 'nope' })).toThrow(
      'Unknown skill',
    );
    const brute = newGame(book, 1, 'brute');
    expect(ids(brute)).toEqual(['bash']);
    expect(ids({ ...brute, level: 2 })).toEqual(['bash', 'second_wind']);
    expect(skillStory('').book?.skills).toBeUndefined();
  });

  it('strikes with bonuses, then tracks a deterministic cooldown that stun also blocks', () => {
    const { book, errors } = skillStory(
      '  power: { name: Power strike, cooldown: 2, strike: { accuracy: 3, damage: 2 } }',
    );
    if (!book) throw new Error(errors.join('\n'));
    const [skill] = book.skills!;
    const power = { kind: 'skill', skill: 'power' } as const;
    const start = newGame(book, 1);
    expect(combatAction(book, start, power)).toEqual(combatAction(book, start, power));
    expect(combatAction(book, start, { kind: 'attack' }, 6).combat?.hp).toBe(20);
    const struck = combatAction(book, start, power, 6);
    expect(struck.combat?.hp).toBe(12);
    expect(struck.combat?.log.slice(1, 3)).toEqual([
      'Round 1: Skill: Power strike.',
      'Round 1: Attack 9 vs 9: dealt 8 damage.',
    ]);
    expect(struck.combat?.skills).toEqual({ power: { used: 1, ready: 4 } });
    expect(skillCooldownLeft(skill, struck)).toBe(2);
    expect(() => combatAction(book, struck, power, 6)).toThrow('Ready in 2 rounds');
    const waited = combatAction(book, struck, defend, 1);
    expect(skillUnavailableReason(book, waited, skill)).toBe('Ready in 1 round');
    const ready = combatAction(book, waited, defend, 1);
    expect(skillUnavailableReason(book, ready, skill)).toBeUndefined();
    if (!ready.combat) throw new Error('Expected combat');
    applyStatus(ready.combat, 'player', { kind: 'stun', rounds: 1 });
    expect(() => combatAction(book, ready, power)).toThrow('Stunned');
  });

  it('inflicts only on a landed strike, limits uses per fight and resolves rollless effects', () => {
    const { book, errors } = skillStory(
      [
        '  trick: { uses: 1, strike: true, inflicts: { status: weakened, rounds: 2, amount: 2 } }',
        '  hex: { uses: 2, inflicts: { status: poison, rounds: 1, amount: 3 } }',
        '  rally: { heal: 5, buffs: { status: fortified, rounds: 2, amount: 3 } }',
      ].join('\n'),
    );
    if (!book) throw new Error(errors.join('\n'));
    const skill = (id: string) => ({ kind: 'skill', skill: id }) as const;
    const start = newGame(book, 1);
    const missed = combatAction(book, start, skill('trick'), 'min');
    expect(missed.combat?.statuses?.enemy).toEqual([]);
    expect(skillUnavailableReason(book, missed, book.skills![0])).toBe('No uses left this fight');
    expect(combatAction(book, start, skill('trick'), 'max').combat?.statuses?.enemy).toEqual([
      { kind: 'weakened', rounds: 2, amount: 2 },
    ]);

    const hexed = combatAction(book, start, skill('hex'));
    expect(hexed.rng).toBe(combatAction(book, start, defend).rng);
    expect(hexed.combat?.statuses?.enemy).toEqual([{ kind: 'poison', rounds: 1, amount: 3 }]);
    expect(skillUsesLeft(book.skills![1], hexed)).toBe(1);

    start.stats.hp = 10;
    const rallied = combatAction(book, start, skill('rally'), 'min');
    expect(rallied.stats.hp).toBe(15);
    expect(rallied.combat?.statuses?.player).toEqual([{ kind: 'fortified', rounds: 2, amount: 3 }]);
    expect(rallied.combat?.log).toContain('Round 1: Skill: rally restored 5 health.');
  });

  it('restores skill usage from saves and drops skills removed by a book update', () => {
    const { book, errors } = skillStory('  power: { cooldown: 2, strike: true }');
    if (!book) throw new Error(errors.join('\n'));
    const used = combatAction(book, newGame(book, 1), { kind: 'skill', skill: 'power' }, 'min');
    const restored = checkSave(book, JSON.parse(JSON.stringify(used)));
    if (!restored.ok) throw new Error(restored.reason);
    expect(restored.state).toEqual(used);
    const damaged = (skills: unknown, bookVersion = used.bookVersion) =>
      checkSave(book, { ...used, bookVersion, combat: { ...used.combat!, skills } });
    expect(damaged({ power: { used: 0 } })).toMatchObject({ ok: false });
    expect(damaged({ power: { used: 1, ready: 'soon' } })).toMatchObject({ ok: false });
    expect(damaged({ ghost: { used: 1 } })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('skill data'),
    });
    const updated = damaged({ ghost: { used: 1 }, power: { used: 1 } }, 'old');
    if (!updated.ok) throw new Error(updated.reason);
    expect(updated.state.combat?.skills).toEqual({ power: { used: 1 } });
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
    expect(next.combat?.log.at(-1)).toContain(
      'Gate guard attack 24 vs 15: critical hit, dealt 12 damage',
    );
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
    if (!restored.ok) throw new Error(restored.reason);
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
    ).toMatchObject({ ok: false, reason: expect.stringContaining('combat status') });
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
    expect(won.scene.combatLog).not.toContain(expect.stringContaining('Self-heal'));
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
      'Round 1: Status: You are stunned and skip your action.',
      'Round 1: Status: guard is stunned and skips its action.',
    ]);
    const weakened = combatAction(book, skipped, { kind: 'defend' }, 'max');
    expect(weakened.stats.hp).toBe(19);
    expect(weakened.combat?.log.at(-1)).toContain('attack 33 vs 15');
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
    if (!legacy.ok) throw new Error(legacy.reason);
    expect(legacy.state.combat?.statuses).toEqual({ player: [], enemy: [] });
    const first = combatAction(book, legacy.state, defend, 'min');
    const pending = combatAction(book, first, defend, 12);
    expect(pending.rng).toBe(first.rng);
    expect(pending.combat).toMatchObject({ round: 2, enemyAbilityState: { windingUp: true } });
    expect(pending.combat?.log.at(-1)).toContain('Defend next round');
    const restored = checkSave(book, JSON.parse(JSON.stringify(pending)));
    if (!restored.ok) throw new Error(restored.reason);
    expect(combatAction(book, restored.state, defend)).toEqual(combatAction(book, pending, defend));
    const blocked = combatAction(book, restored.state, defend, 12);
    expect(blocked.stats.hp).toBe(20);
    expect(blocked.combat?.log.at(-1)).toContain('attack 14 vs 15: missed');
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
    expect(healed.combat?.log.at(-1)).toContain('regained 8 health');
    const enraged = combatAction(book, healed, { kind: 'defend' }, 14);
    expect(enraged.stats.hp).toBe(16);
    const lowAgain = combatAction(book, combatAction(book, enraged, attack, 6), attack, 2);
    expect(lowAgain.combat?.hp).toBe(4);
    expect(lowAgain.combat?.log.filter((line) => line.includes('regained'))).toHaveLength(1);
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
    expect(next.scene.combatLog?.at(-1)).toContain('Enemy retreat: guard fled.');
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
    expect(next.combat?.log.at(-1)).toBe(
      `Round 1: guard attack ${attack} vs 15: dealt ${damage} damage.`,
    );
    const restored = checkSave(book, JSON.parse(JSON.stringify(state)));
    if (!restored.ok) throw new Error(restored.reason);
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
