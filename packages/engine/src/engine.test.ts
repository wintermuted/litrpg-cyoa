import { describe, expect, it } from 'vitest';
import {
  checkSave,
  choose,
  combatAction,
  editPlaytestState,
  enterPassage,
  jumpToPassage,
  newGame,
  rollCheck,
  setEquipment,
  spendStatPoints,
  consumeItem,
  type PlaytestEdits,
} from './engine';
import { applyAffinity } from './elements';
import { createRng } from './rng';
import { combatSkillAvailability, learnedSkills } from './skills';
import {
  combatBook,
  compileFixture,
  COMBAT_YAML,
  COMBAT_MD,
  logEntries,
  SKILLS_YAML,
  TEST_MD,
  TEST_YAML,
  testBook,
  thrownMessage,
} from './testFixtures';
import type { CombatLogEntry } from './messages';
import type { BookDef, GameState } from './types';

const book = testBook();
const choiceId = (s: GameState, text: string) => {
  const c = s.scene.choices.find((x) => x.text === text);
  if (!c) throw new Error(`No choice "${text}"`);
  return c.id;
};
const checkId = (s: GameState, label: string) => s.scene.checks.find((c) => c.label === label)!.id;

describe('engine', () => {
  it('keeps combatant health independent, targets a selected enemy, and saves group progress', () => {
    const grouped = combatBook(
      COMBAT_YAML.replace('hp: 20', 'hp: 1'),
      COMBAT_MD.replace('combat: goblin ->', 'combat: goblin + goblin ->'),
    );
    const start = newGame(grouped, 41);
    expect(start.combat?.additionalEnemies).toEqual([{ enemy: 'goblin', hp: 1, statuses: [] }]);

    const hitSecond = combatAction(grouped, start, { kind: 'attack', target: 1 }, 'max');
    expect(hitSecond.scene.passageId).toBe('fight');
    expect(hitSecond.combat).toMatchObject({
      hp: 1,
      additionalEnemies: [{ enemy: 'goblin', hp: 0 }],
    });
    expect(hitSecond.combat?.events).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'attack', target: 1 })]),
    );
    expect(checkSave(grouped, JSON.parse(JSON.stringify(hitSecond)))).toMatchObject({ ok: true });

    const won = combatAction(grouped, hitSecond, { kind: 'attack', target: 0 }, 'max');
    expect(won.scene.passageId).toBe('win');
    expect(won.combat).toBeUndefined();
  });

  it('uses the highest flee difficulty among living group members', () => {
    const yaml = COMBAT_YAML.replace(
      '  goblin: { name: Goblin, hp: 20, attack: 0, defense: 10, damage: 2, fleeDc: 10 }',
      '  goblin: { name: Goblin, hp: 20, attack: 0, defense: 10, damage: 2, fleeDc: 10 }\n  wolf: { name: Wolf, hp: 20, attack: 0, defense: 10, damage: 2, fleeDc: 25 }',
    );
    const grouped = combatBook(
      yaml,
      COMBAT_MD.replace('combat: goblin ->', 'combat: goblin + wolf ->'),
    );
    const state = newGame(grouped, 41);
    const failedFlee = combatAction(grouped, state, { kind: 'flee' }, 'max');
    expect(failedFlee.scene.passageId).toBe('fight');
    const turns = logEntries(failedFlee.combat!.log).filter(({ key }) =>
      key.startsWith('log.enemy'),
    );
    expect(turns[0].params).toMatchObject({ name: 'Goblin' });
    expect(turns[1].params).toMatchObject({ name: 'Wolf' });
  });

  it('initializes new encounter members when loading an older save', () => {
    const makeBook = (group: string, version: string) => ({
      ...combatBook(COMBAT_YAML, COMBAT_MD.replace('combat: goblin ->', `combat: ${group} ->`)),
      version,
    });
    const solo = makeBook('goblin', 'solo');
    const pair = makeBook('goblin + goblin', 'pair');
    const trio = makeBook('goblin + goblin + goblin', 'trio');
    const added = checkSave(pair, newGame(solo, 41));
    expect(added).toMatchObject({
      ok: true,
      state: { combat: { additionalEnemies: [{ enemy: 'goblin', hp: 20, statuses: [] }] } },
    });
    const pairState = combatAction(pair, newGame(pair, 41), { kind: 'attack', target: 1 }, 'max');
    const damaged = pairState.combat!.additionalEnemies![0].hp;
    expect(damaged).toBeLessThan(20);
    expect(pairState.combat!.log[0]).toEqual({
      key: 'log.blocks',
      params: { names: ['Goblin', 'Goblin'], count: 2 },
    });
    expect(pairState.combat!.log[1]).toMatchObject({
      round: 1,
      target: 1,
      targetName: { key: 'enemy.numbered', params: { name: 'Goblin', number: 2 } },
      key: 'log.playerCritical',
    });
    const olderLog = structuredClone(pairState);
    olderLog.combat!.log[1] = {
      ...(olderLog.combat!.log[1] as CombatLogEntry),
      targetName: 'Goblin 2',
    };
    expect(checkSave(pair, olderLog)).toMatchObject({ ok: true });
    expect(checkSave(trio, pairState)).toMatchObject({
      ok: true,
      state: { combat: { additionalEnemies: [{ hp: damaged }, { hp: 20, statuses: [] }] } },
    });
  });

  it('keeps targeted item statuses and enemy ability state independent', () => {
    const yaml = COMBAT_YAML.replace(
      '  potion: { name: Potion, heal: 4 }',
      '  potion: { name: Potion, heal: 4 }\n  venom: { name: Venom, inflicts: { status: poison, rounds: 2, amount: 1 } }',
    ).replace('inventory: { potion: 1 }', 'inventory: { potion: 1, venom: 1 }');
    const grouped = combatBook(
      yaml.replace(
        'fleeDc: 10 }',
        'fleeDc: 10, abilities: [{ kind: heavy, every: 2, damageBonus: 2 }] }',
      ),
      COMBAT_MD.replace('combat: goblin ->', 'combat: goblin + goblin ->'),
    );
    const initial = newGame(grouped, 41);
    const venom = combatAction(grouped, initial, { kind: 'item', item: 'venom', target: 1 }, 'min');
    expect(venom.combat?.additionalEnemies?.[0].statuses).toEqual([
      { kind: 'poison', rounds: 2, amount: 1 },
    ]);

    const first = combatAction(grouped, initial, { kind: 'defend' }, 'min');
    const winding = combatAction(grouped, first, { kind: 'defend' }, 'min');
    expect(winding.combat?.enemyAbilityState?.windingUp).toBe(true);
    expect(winding.combat?.additionalEnemies?.[0].abilityState?.windingUp).toBe(true);
  });

  it('scales hits by elemental affinity after crits and flat bonuses, and keeps saves valid', () => {
    const elemental = (affinity: string) =>
      combatBook(
        COMBAT_YAML.replace(
          '  potion: { name: Potion, heal: 4 }',
          '  potion: { name: Potion, heal: 4 }\n  brand: { name: Brand, equip: { str: 1 }, element: fire }',
        ).replace('hp: 20, attack: 0', `hp: 100, ${affinity}, attack: 0`) +
          SKILLS_YAML.replace('damageBonus: 3 }', 'damageBonus: 3, element: frost }'),
      );
    const armed = (book: BookDef) => {
      const start = newGame(book, 42, 'guard');
      start.inventory.brand = 1;
      start.equipment = 'brand';
      return start;
    };
    const attack = { kind: 'attack' } as const;
    const lastLine = (state: GameState) =>
      logEntries(state.combat?.log).find(({ key }) => key.startsWith('log.player'));
    const crit = (damage: number, element?: string, affinity?: string, hit = 23) => ({
      round: 1,
      key: affinity
        ? 'log.playerCriticalAffinity'
        : element
          ? 'log.playerCriticalElement'
          : 'log.playerCritical',
      params: {
        hit,
        defense: 10,
        damage,
        ...(element ? { element } : {}),
        ...(affinity ? { affinity } : {}),
      },
    });

    const weakToFire = elemental('weak: [fire]');
    const bare = combatAction(weakToFire, newGame(weakToFire, 42, 'guard'), attack, 'max');
    expect(lastLine(bare)).toEqual(crit(14, undefined, undefined, 22));
    const burned = combatAction(weakToFire, armed(weakToFire), attack, 'max');
    // 2d6 crit (12) + STR 3 = 15, then ×1.5 rounded up.
    expect(lastLine(burned)).toEqual(crit(23, 'fire', 'weak'));
    expect(burned.combat?.hp).toBe(77);
    expect(burned.combat?.events).toContainEqual({
      kind: 'attack',
      attacker: 'player',
      roll: 20,
      damage: 23,
      element: 'fire',
      affinity: 'weak',
    });
    const frostStrike = combatAction(
      weakToFire,
      armed(weakToFire),
      { kind: 'skill', skill: 'cleave' },
      'max',
    );
    expect(lastLine(frostStrike)).toEqual(crit(18, 'frost', undefined, 25));

    expect(
      lastLine(
        combatAction(
          elemental('resist: [fire]'),
          armed(elemental('resist: [fire]')),
          attack,
          'max',
        ),
      ),
    ).toEqual(crit(7, 'fire', 'resist'));
    const immune = elemental('immune: [fire]');
    const shrugged = combatAction(immune, armed(immune), attack, 'max');
    expect(lastLine(shrugged)).toEqual(crit(0, 'fire', 'immune'));
    expect(shrugged.combat?.hp).toBe(100);
    const bludgeoned = elemental('weak: [physical]');
    expect(lastLine(combatAction(bludgeoned, newGame(bludgeoned, 42), attack, 'max'))).toEqual(
      crit(21, 'physical', 'weak', 22),
    );
    expect([1, 5].map((damage) => applyAffinity(damage, 'resist'))).toEqual([1, 2]);
    expect(applyAffinity(1, 'weak')).toBe(2);

    const saved = checkSave(weakToFire, JSON.parse(JSON.stringify(burned)));
    if (!saved.ok) throw new Error(saved.reason.key);
    expect(combatAction(weakToFire, saved.state, attack)).toEqual(
      combatAction(weakToFire, burned, attack),
    );
    const damaged = structuredClone(burned);
    damaged.combat!.events!.push({
      kind: 'attack',
      attacker: 'player',
      roll: 5,
      element: 'ice' as never,
    });
    expect(checkSave(weakToFire, damaged).ok).toBe(false);
  });
  it('uses the regular attack rules for strikes and persists cooldowns and charges', () => {
    const book = combatBook(COMBAT_YAML + SKILLS_YAML);
    const skill = { kind: 'skill', skill: 'cleave' } as const;
    const start = newGame(book, 42, 'guard');
    const used = combatAction(book, start, skill, 'min');
    expect(used.combat?.log).toContainEqual({
      round: 1,
      key: 'log.playerFumble',
      params: { hit: 5, defense: 10 },
    });
    expect(start.combat?.skillUses).toEqual({});
    expect(used.combat?.skillUses?.cleave).toEqual({ lastRound: 1, uses: 1 });
    const loaded = checkSave(book, JSON.parse(JSON.stringify(used)));
    if (!loaded.ok) throw new Error(loaded.reason.key);
    expect(thrownMessage(() => combatAction(book, loaded.state, skill))).toEqual({
      key: 'errors.skillUnavailable',
      params: { reason: { key: 'skill.cooldown', params: { count: 1 } } },
    });
    const waited = combatAction(book, loaded.state, { kind: 'defend' }, 'min');
    const finished = combatAction(book, waited, skill, 'max');
    expect(finished.combat?.events).toContainEqual({
      kind: 'attack',
      attacker: 'player',
      roll: 20,
      damage: 17,
    });
    expect(combatAction(book, waited, skill, 'max')).toEqual(finished);
    const replay = checkSave(book, waited);
    if (!replay.ok) throw new Error(replay.reason.key);
    expect(combatAction(book, replay.state, skill)).toEqual(combatAction(book, waited, skill));
    expect(thrownMessage(() => combatAction(book, finished, skill)).params).toEqual({
      reason: { key: 'skill.noUses' },
    });
    expect(enterPassage(book, finished, 'fight').combat?.skillUses).toEqual({});

    const legacy = structuredClone(start);
    delete legacy.combat?.skillUses;
    expect(checkSave(book, legacy)).toMatchObject({
      ok: true,
      state: { combat: { skillUses: {} } },
    });
    const damaged = structuredClone(used);
    damaged.combat!.skillUses!.cleave.lastRound = 2;
    expect(checkSave(book, damaged)).toMatchObject({
      ok: false,
      reason: { key: 'save.combatSkills' },
    });
  });

  it('learns skills from origins and levels, respects stun, and applies statuses next round', () => {
    const book = combatBook(COMBAT_YAML + SKILLS_YAML);
    const daze = { kind: 'skill', skill: 'daze' } as const;
    const start = newGame(book, 42, 'guard');
    expect(learnedSkills(book, start).map(({ id }) => id)).toEqual(['cleave', 'brace']);
    expect(learnedSkills(book, newGame(book, 42))).toEqual([]);
    expect(thrownMessage(() => combatAction(book, start, daze)).params).toEqual({
      reason: { key: 'skill.notLearned' },
    });

    const trained = { ...start, xp: 10, level: 2 };
    expect(learnedSkills(book, trained).map(({ id }) => id)).toEqual(['cleave', 'brace', 'daze']);
    const debuffed = combatAction(book, trained, daze, 'min');
    expect(debuffed.combat?.log).toContainEqual({
      round: 1,
      key: 'log.enemyFumble',
      params: { name: 'Goblin', hit: 1, defense: 13 },
    });
    expect(debuffed.combat?.statuses?.enemy).toEqual([{ kind: 'stun', rounds: 1 }]);
    const buffed = combatAction(book, debuffed, { kind: 'skill', skill: 'brace' }, 'min');
    expect(buffed.combat?.log).toContainEqual({
      round: 2,
      key: 'log.enemyStunned',
      params: { name: 'Goblin' },
    });
    expect(buffed.combat?.statuses?.player).toEqual([{ kind: 'fortified', rounds: 2, amount: 3 }]);
    const fortified = combatAction(book, buffed, { kind: 'defend' }, 'min');
    expect(fortified.combat?.log).toContainEqual({
      round: 3,
      key: 'log.enemyFumble',
      params: { name: 'Goblin', hit: 1, defense: 21 },
    });

    fortified.combat!.statuses!.player.push({ kind: 'stun', rounds: 1 });
    expect(combatSkillAvailability(learnedSkills(book, trained)[2], fortified).reason).toEqual({
      key: 'skill.stunned',
    });
    expect(thrownMessage(() => combatAction(book, fortified, daze)).params).toEqual({
      reason: { key: 'skill.stunned' },
    });
    expect(fortified.combat?.skillUses?.daze).toEqual({ lastRound: 1, uses: 1 });
  });

  it('resolves skill healing and buffs before an elemental strike and applies debuffs only on a hit', () => {
    const book = combatBook(
      COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 10, immune: [frost]') +
        SKILLS_YAML.replace(
          'effect: { kind: strike, attackBonus: 2, damageBonus: 3 }',
          `effects:
      - { kind: inflict, status: stun, rounds: 1 }
      - { kind: strike, damageBonus: 3, element: frost }
      - { kind: buff, status: fortified, rounds: 2, amount: 3 }
      - { kind: heal, amount: 4 }`,
        ),
    );
    const start = newGame(book, 42, 'guard');
    start.stats.hp = 8;
    const action = { kind: 'skill', skill: 'cleave' } as const;
    const miss = combatAction(book, start, action, 'min');
    expect(miss.stats.hp).toBe(10);
    expect(miss.combat?.skillUses?.cleave).toEqual({ lastRound: 1, uses: 1 });
    expect(miss.combat?.statuses?.enemy ?? []).toEqual([]);
    expect(miss.combat?.log.slice(1, 5)).toEqual([
      { round: 1, key: 'log.skillHealed', params: { skill: 'Cleave', amount: 2 } },
      {
        round: 1,
        key: 'log.skillBuffed',
        params: { skill: 'Cleave', status: 'fortified', count: 2 },
      },
      { round: 1, key: 'log.skillUsed', params: { skill: 'Cleave' } },
      { round: 1, key: 'log.playerFumble', params: { hit: 3, defense: 10 } },
    ]);

    const hit = combatAction(book, start, action, 'max');
    expect(hit.combat?.skillUses?.cleave).toEqual({ lastRound: 1, uses: 1 });
    expect(hit.combat?.statuses?.enemy).toEqual([{ kind: 'stun', rounds: 1 }]);
    expect(hit.combat?.log).toContainEqual({
      round: 1,
      key: 'log.playerCriticalAffinity',
      params: { hit: 22, defense: 10, damage: 0, element: 'frost', affinity: 'immune' },
    });
    expect(hit.combat?.log).toContainEqual({
      round: 1,
      key: 'log.skillInflicted',
      params: { skill: 'Cleave', status: 'stun', name: 'Goblin', count: 1 },
    });
  });

  it('keeps the original run seed through moves, undo snapshots and save restoration', () => {
    const start = newGame(book, 0);
    const next = rollCheck(book, start, checkId(start, 'Leap the gap'));
    expect(next.rng).not.toBe(start.rng);
    expect(next.runSeed).toBe(0);
    expect(start.runSeed).toBe(0);
    const restored = checkSave(book, JSON.parse(JSON.stringify(next)));
    expect(restored).toMatchObject({ ok: true, state: { runSeed: 0, rng: next.rng } });
    expect(rollCheck(book, newGame(book, next.runSeed), checkId(start, 'Leap the gap'))).toEqual(
      next,
    );
  });

  it('loads legacy seeds without inventing a starting seed and preserves book-update migration', () => {
    const start = newGame(book, 4294967295);
    const { runSeed: _runSeed, ...legacy } = start;
    const restored = checkSave(book, legacy);
    expect(restored.ok && restored.state.runSeed).toBeUndefined();
    expect(checkSave({ ...book, version: 'updated' }, start)).toMatchObject({
      ok: true,
      state: { runSeed: 4294967295, bookVersion: 'updated' },
      warning: { key: 'save.bookUpdated' },
    });
  });

  it.each([-1, 4294967296, 1.5, '42', null, NaN, Infinity])(
    'rejects invalid original seed metadata: %s',
    (runSeed) => {
      expect(checkSave(book, { ...newGame(book, 42), runSeed })).toMatchObject({
        ok: false,
        reason: { key: 'save.invalidSeed' },
      });
    },
  );

  it('refreshes requirements on gear changes without repeating entry effects or consuming dice', () => {
    const yaml = TEST_YAML.replace('key: Brass key', 'key: { name: Brass key, equip: { dex: 2 } }');
    const md = TEST_MD.replace('req: has(key)', 'req: has(key) && dex >= 5').replace(
      '## door\n',
      '## door\n{take: key}\nDexterity: {{dex}}.\n',
    );
    const out = compileFixture(yaml, md);
    if (!out.book) throw new Error(out.errors.join('\n'));
    const book = out.book;
    const original = newGame(book, 42);
    const id = choiceId(original, 'Open the door');
    const equipped = setEquipment(book, original, 'key');

    expect(original.scene.choices[id].locked).toBe(true);
    expect(equipped.scene.choices[id].locked).toBe(false);
    expect(equipped.stats).toEqual(original.stats);
    expect(equipped.inventory).toEqual(original.inventory);
    expect(equipped.rng).toBe(original.rng);
    expect(setEquipment(book, equipped).scene.choices[id].locked).toBe(true);
    expect(() => setEquipment(book, original, 'gold')).toThrow('not available');
    expect(checkSave(book, JSON.parse(JSON.stringify(equipped)))).toEqual({
      ok: true,
      state: equipped,
    });
    expect(checkSave(book, { ...equipped, inventory: {} })).toMatchObject({ ok: false });

    const door = choose(book, equipped, id);
    expect(door.equipment).toBeUndefined();
    expect(door.scene.markdown).toContain('Dexterity: 3.');
  });

  it('heals outside combat as a refreshing move without consuming dice', () => {
    const yaml = TEST_YAML.replace(
      'gold: Gold',
      'gold: Gold\n  potion: { name: Potion, heal: 2 }',
    ).replace('inventory: { gold: 2 }', 'inventory: { gold: 2, potion: 3 }');
    const md = TEST_MD.replace('req: has(key)', 'req: has(key) && hp >= 5');
    const out = compileFixture(yaml, md);
    if (!out.book) throw new Error(out.errors.join('\n'));
    const book = out.book;
    const hurt = newGame(book, 42);
    hurt.stats.hp = 1;
    const id = choiceId(hurt, 'Open the door');

    const once = consumeItem(book, hurt, 'potion');
    expect(hurt.stats.hp).toBe(1);
    expect(once.stats.hp).toBe(3);
    expect(once.inventory.potion).toBe(2);
    expect(once.rng).toBe(hurt.rng);
    expect(once.scene.choices[id].locked).toBe(true);
    const twice = consumeItem(book, once, 'potion');
    expect(twice.stats.hp).toBe(5);
    expect(twice.scene.choices[id].locked).toBe(false);
    expect(() => consumeItem(book, twice, 'potion')).toThrow('full health');
    expect(() => consumeItem(book, hurt, 'gold')).toThrow('not available');
    const fight = combatBook();
    expect(() => consumeItem(fight, newGame(fight, 1), 'potion')).toThrow('combat panel');
  });

  describe('playtesting', () => {
    it('forces every check die, preserves the seeded draw count and never mutates undo snapshots', () => {
      const out = compileFixture(TEST_YAML, TEST_MD.replace('dex + 1d6 >= 4', '2d6 >= 7'));
      if (!out.book) throw new Error(out.errors.join('\n'));
      const book = out.book;
      const state = newGame(book, 42);
      const snapshot = structuredClone(state);
      const low = rollCheck(book, state, 0, 'min');
      const high = rollCheck(book, state, 0, 'max');
      expect(low.scene.passageId).toBe('lose');
      expect(high.scene.passageId).toBe('win');
      expect(low.scene.lastRoll!.rolls[0].values).toEqual([1, 1]);
      expect(high.scene.lastRoll!.rolls[0].values).toEqual([6, 6]);
      expect(rollCheck(book, state, 0, 4).scene.lastRoll!.rolls[0].values).toEqual([4, 4]);
      const normal = rollCheck(book, state, 0);
      expect(low.rng).toBe(normal.rng);
      expect(high.rng).toBe(normal.rng);
      expect(state).toEqual(snapshot);
      expect(rollCheck(book, state, 0, undefined)).toEqual(normal);
      expect(() => rollCheck(book, state, 0, 7)).toThrow(/between 1 and 6/);
      expect(() => rollCheck(book, state, 0, NaN)).toThrow(/whole number/);
      expect(() => rollCheck(book, state, 0, 1.5)).toThrow(/whole number/);
      expect(checkSave(book, JSON.parse(JSON.stringify(high)))).toEqual({ ok: true, state: high });
      const resumed = jumpToPassage(book, high, 'start');
      const loaded = checkSave(book, JSON.parse(JSON.stringify(resumed)));
      if (!loaded.ok) throw new Error(loaded.reason.key);
      expect(rollCheck(book, loaded.state, 0)).toEqual(rollCheck(book, resumed, 0));
    });

    it('forces combat attack, damage, enemy and flee dice without saving the override', () => {
      const book = combatBook();
      const state = newGame(book, 42);
      const high = combatAction(book, state, { kind: 'attack' }, 'max');
      // A forced max d20 is a natural 20: both sides crit and roll damage dice twice.
      expect(high.combat!.hp).toBe(6);
      expect(high.stats.hp).toBe(6);
      expect(high.combat!.log).toContainEqual({
        round: 1,
        key: 'log.playerCritical',
        params: { hit: 22, defense: 10, damage: 14 },
      });
      expect(high.combat!.log).toContainEqual({
        round: 1,
        key: 'log.enemyCritical',
        params: { name: 'Goblin', hit: 20, defense: 13, damage: 4 },
      });
      const rng = createRng(state.rng);
      rng.int(1, 20);
      rng.int(1, 6);
      rng.int(1, 6);
      rng.int(1, 20);
      expect(high.rng).toBe(rng.seed);
      const low = combatAction(book, state, { kind: 'attack' }, 'min');
      expect(low.combat!.hp).toBe(20);
      expect(low.stats.hp).toBe(10);
      expect(logEntries(low.combat!.log).map(({ key }) => key)).toContain('log.playerFumble');
      expect(combatAction(book, state, { kind: 'flee' }, 'max').scene.passageId).toBe('escape');
      expect(combatAction(book, state, { kind: 'flee' }, 'min').scene.passageId).toBe('fight');
      expect(() => combatAction(book, state, { kind: 'attack' }, 20)).toThrow(/between 1 and 6/);
      expect(state.combat!.round).toBe(0);
      const loaded = checkSave(book, JSON.parse(JSON.stringify(high)));
      if (!loaded.ok) throw new Error(loaded.reason.key);
      expect(combatAction(book, loaded.state, { kind: 'defend' })).toEqual(
        combatAction(book, high, { kind: 'defend' }),
      );
    });

    it('jumps past locked routes, applies entry rules and resets combat immutably', () => {
      const state = newGame(book, 42);
      const snapshot = structuredClone(state);
      expect(jumpToPassage(book, state, 'shop').scene.passageId).toBe('shop');
      const door = jumpToPassage(book, state, 'door');
      expect(door.flags.opened).toBe(true);
      expect(door.visited.door).toBe(1);
      expect(door.turn).toBe(state.turn + 1);
      expect(jumpToPassage(book, state, 'hurt').scene.passageId).toBe('dead');
      expect(() => jumpToPassage(book, state, 'missing')).toThrow(/Unknown passage/);
      expect(state).toEqual(snapshot);
      const fight = combatBook();
      const round = combatAction(fight, newGame(fight, 1), { kind: 'attack' }, 'max');
      expect(jumpToPassage(fight, round, 'fight').combat).toMatchObject({ hp: 20, round: 0 });
      const escaped = jumpToPassage(fight, round, 'escape');
      expect(escaped.combat).toBeUndefined();
      expect(escaped.scene.combatLog).toBeUndefined();
      expect(checkSave(fight, JSON.parse(JSON.stringify(escaped)))).toEqual({
        ok: true,
        state: escaped,
      });
    });

    it('edits live state, clamps stats and refreshes branches without replaying effects or dice', () => {
      const out = compileFixture(
        `${TEST_YAML}\nleveling:\n  thresholds: [0, 25, 75]\n  pointsPerLevel: 2`,
        TEST_MD.replace('You have {{gold}} gold.', 'Text roll {{1d6}}.'),
      );
      if (!out.book) throw new Error(out.errors.join('\n'));
      const book = out.book;
      const state = newGame(book, 42);
      const snapshot = structuredClone(state);
      const edits = {
        stats: { hp: 100, dex: 6 },
        inventory: { gold: 9 },
        flags: { opened: true, note: 'test', score: 2 },
        xp: 25,
        level: 2,
        statPoints: 2,
      };
      const next = editPlaytestState(book, state, edits);
      expect(next).toMatchObject({
        stats: { hp: 5, dex: 6 },
        inventory: { gold: 9 },
        xp: 25,
        level: 2,
        statPoints: 2,
      });
      expect(next.scene.choices.find((c) => c.text === 'Secret path')).toBeDefined();
      expect(next.scene.choices.find((c) => c.text === 'Buy a sword')!.locked).toBe(false);
      expect(next.scene.choices.find((c) => c.text === 'Open the door')!.locked).toBe(true);
      expect(next.scene.markdown).toBe(state.scene.markdown);
      expect(next.rng).toBe(state.rng);
      expect(next.visited).toEqual(state.visited);
      expect(state).toEqual(snapshot);
      expect(checkSave(book, JSON.parse(JSON.stringify(next)))).toEqual({ ok: true, state: next });
      expect(
        spendStatPoints(book, next, { dex: 0 }).scene.choices.find((c) => c.text === 'Secret path'),
      ).toBeDefined();
      const invalid: Partial<PlaytestEdits>[] = [
        { stats: { hp: NaN, dex: 1 } },
        { stats: { hp: 1 } },
        { stats: { ...edits.stats, unknown: 2 } },
        { inventory: { gold: -1 } },
        { inventory: { gold: 1.5 } },
        { inventory: { missing: 1 } },
        { flags: { hp: true } },
        { flags: { score: Infinity } },
        { xp: 25, level: 1 },
        { statPoints: 3 },
      ];
      for (const patch of invalid) {
        expect(() => editPlaytestState(book, state, { ...edits, ...patch })).toThrow();
      }
      const fight = combatBook();
      const active = newGame(fight, 42);
      expect(
        thrownMessage(() =>
          editPlaytestState(fight, active, { ...active, stats: { ...active.stats, hp: 0 } }),
        ),
      ).toEqual({ key: 'errors.invalidPlaytestState', params: { reason: { key: 'save.combat' } } });
    });
  });

  describe('leveling', () => {
    const yaml = `${TEST_YAML}\nleveling:\n  thresholds: [0, 25, 75]\n  pointsPerLevel: 2\n`;
    const makeBook = (reward = '+25') => {
      const out = compileFixture(
        yaml,
        TEST_MD.replace(
          'You have {{gold}} gold.',
          `{xp: ${reward}}\nLevel {{level}}, XP {{xp}}. Text roll {{1d6}}.\n[[Trained -> win | req: dex >= 4]]`,
        ),
      );
      if (!out.book) throw new Error(out.errors.join('\n'));
      return out.book;
    };

    it('awards exact thresholds, multiple levels and caps levels but not XP', () => {
      const book = makeBook();
      const initial = newGame(book, 42);
      expect(initial).toMatchObject({ xp: 25, level: 2, statPoints: 2 });
      expect(initial.scene.markdown).toContain('Level 2, XP 25');
      expect(newGame(makeBook('24'), 42)).toMatchObject({ xp: 24, level: 1, statPoints: 0 });
      const multiple = newGame(makeBook('100'), 42);
      expect(multiple).toMatchObject({ xp: 100, level: 3, statPoints: 4 });
      expect(enterPassage(makeBook('100'), multiple, 'start')).toMatchObject({
        xp: 200,
        level: 3,
        statPoints: 4,
      });
    });

    it('spends points immutably, refreshes choices and never repeats passage effects or text dice', () => {
      const book = makeBook('25 + 1d2');
      const initial = newGame(book, 99);
      const snapshot = structuredClone(initial);
      const next = spendStatPoints(book, initial, { dex: 1 });
      expect(initial).toEqual(snapshot);
      expect(next).toMatchObject({
        xp: initial.xp,
        level: 2,
        statPoints: 1,
        rng: initial.rng,
        inventory: initial.inventory,
      });
      expect(next.stats.dex).toBe(4);
      expect(next.scene.markdown).toBe(initial.scene.markdown);
      expect(next.scene.choices[0].locked).toBe(false);
      expect(initial.scene.choices[0].locked).toBe(true);
      expect(spendStatPoints(book, snapshot, { dex: 1 })).toEqual(next);
      const invalidAllocations: Record<string, number>[] = [
        { hp: 1 },
        { dex: 3 },
        { dex: -1 },
        { dex: 0.5 },
        { unknown: 1 },
        { dex: Infinity },
      ];
      for (const allocation of invalidAllocations) {
        expect(() => spendStatPoints(book, initial, allocation)).toThrow();
      }
      expect(spendStatPoints(book, initial, {})).toMatchObject({ statPoints: 2 });
    });

    it('refuses to spend points in a book without leveling, even when none are allocated', () => {
      const unleveled = testBook();
      expect(thrownMessage(() => spendStatPoints(unleveled, newGame(unleveled, 1), {}))).toEqual({
        key: 'errors.statPointsNeedLeveling',
      });
    });

    it('round-trips progression, migrates legacy saves and rejects malformed progression', () => {
      const book = makeBook();
      const state = spendStatPoints(book, newGame(book, 1), { dex: 1 });
      expect(checkSave(book, JSON.parse(JSON.stringify(state)))).toEqual({ ok: true, state });
      const legacy: Partial<GameState> = structuredClone(state);
      delete legacy.xp;
      delete legacy.level;
      delete legacy.statPoints;
      expect(checkSave(book, legacy)).toMatchObject({
        ok: true,
        state: { xp: 0, level: 1, statPoints: 0, inventory: state.inventory },
      });
      for (const patch of [
        { xp: -1 },
        { xp: NaN },
        { xp: 0 },
        { level: 3 },
        { statPoints: -1 },
        { statPoints: 3 },
        { xp: undefined },
      ]) {
        expect(checkSave(book, { ...state, ...patch })).toMatchObject({ ok: false });
      }
    });

    it('migrates valid progression across threshold and point rebalancing', () => {
      const originalBook = makeBook();
      const original = newGame(originalBook, 1);
      const changedThresholds = compileFixture(
        yaml.replace('[0, 25, 75]', '[0, 50, 100]'),
        TEST_MD.replace('You have {{gold}} gold.', '{xp: +25}\nLevel {{level}}, XP {{xp}}.'),
      );
      if (!changedThresholds.book) throw new Error(changedThresholds.errors.join('\n'));
      expect(checkSave(changedThresholds.book, original)).toMatchObject({
        ok: true,
        state: { xp: 25, level: 1, statPoints: 2 },
      });

      const changedPoints = compileFixture(
        yaml.replace('pointsPerLevel: 2', 'pointsPerLevel: 1'),
        TEST_MD.replace('You have {{gold}} gold.', '{xp: +25}\nLevel {{level}}, XP {{xp}}.'),
      );
      if (!changedPoints.book) throw new Error(changedPoints.errors.join('\n'));
      expect(checkSave(changedPoints.book, original)).toMatchObject({
        ok: true,
        state: { xp: 25, level: 2, statPoints: 2 },
      });
    });

    it('reuses cached passage dice and passage-time gate context after allocation', () => {
      const source = TEST_MD.replace(
        'You have {{gold}} gold.',
        '{xp: +25}\n{if: dex + 1d6 >= 5}\n[[Gated -> win | req: dex + 1d6 >= 7]]\n{/if}',
      );
      const out = compileFixture(yaml, source);
      if (!out.book) throw new Error(out.errors.join('\n'));
      for (let seed = 1; seed <= 30; seed++) {
        const state = newGame(out.book, seed);
        const after = spendStatPoints(out.book, state, {});
        expect(after.sceneDice).toEqual(state.sceneDice);
        expect(after.scene.choices).toEqual(state.scene.choices);
        expect(after.rng).toBe(state.rng);
        expect(checkSave(out.book, JSON.parse(JSON.stringify(after)))).toMatchObject({
          ok: true,
          state: {
            sceneDice: state.sceneDice,
            sceneContexts: state.sceneContexts,
            sceneSeed: state.sceneSeed,
          },
        });
      }

      const claimed = TEST_MD.replace('You have {{gold}} gold.', '[[Enter -> door]]').replace(
        '## door\n{set: opened = true}\n{if: opened}Opened.{else}Closed.{/if}\n[[Back -> start]]',
        '## door\n{xp: +25}\n{if: !opened}{set: opened = true}[[Continue -> win]]{/if}',
      );
      const claimedBook = compileFixture(yaml, claimed);
      if (!claimedBook.book) throw new Error(claimedBook.errors.join('\n'));
      const door = choose(claimedBook.book, newGame(claimedBook.book, 1), 0);
      expect(door.flags.opened).toBe(true);
      expect(door.scene.choices.map((choice) => choice.text)).toEqual(['Continue']);
      expect(
        spendStatPoints(claimedBook.book, door, {}).scene.choices.map((choice) => choice.text),
      ).toEqual(['Continue']);
    });

    it('starts combat when allocation activates its passage branch', () => {
      const md = COMBAT_MD.replace(
        '{give: potion}\n{combat: goblin -> win | lose | escape}\n[[Leave -> escape]]\n{check: 1d6 > 0 -> win | lose}',
        '{xp: +25}\n{if: str >= 3}{combat: goblin -> win | lose}{else}[[Wait -> escape]]{/if}',
      );
      const book = combatBook(
        `${COMBAT_YAML}\nleveling:\n  thresholds: [0, 25, 75]\n  pointsPerLevel: 2`,
        md,
      );
      const initial = newGame(book, 1);
      expect(initial.combat).toBeUndefined();
      const allocated = spendStatPoints(book, initial, { str: 1 });
      expect(allocated.combat).toMatchObject({ enemy: 'goblin', hp: 20, round: 0 });
      expect(allocated.scene.ending).toBe(false);
    });

    it('preserves deterministic XP rolls and rejects invalid dynamic awards', () => {
      expect(newGame(makeBook('1d6 + 25'), 42)).toEqual(newGame(makeBook('1d6 + 25'), 42));
      expect(() => newGame(makeBook('hp - 10'), 42)).toThrow(/XP awards/);
    });

    it('awards enemy XP once on victory, before victory passage requirements', () => {
      const yaml = `${COMBAT_YAML.replace('hp: 20', 'hp: 1').replace('defense: 10', 'defense: 0').replace('fleeDc: 10', 'fleeDc: 0, xp: 25')}\nleveling:\n  thresholds: [0, 25, 75]\n  pointsPerLevel: 2`;
      const book = combatBook(
        yaml,
        COMBAT_MD.replace(
          'Victory.',
          'Victory at level {{level}}.\n[[Veteran -> escape | req: level >= 2]]',
        ),
      );
      const initial = newGame(book, 1);
      const victory = combatAction(book, initial, { kind: 'attack' });
      expect(victory).toMatchObject({ xp: 25, level: 2, statPoints: 2 });
      expect(victory.scene.markdown).toContain('Victory at level 2');
      expect(victory.scene.choices[0].locked).toBe(false);
      expect(checkSave(book, JSON.parse(JSON.stringify(victory)))).toEqual({
        ok: true,
        state: victory,
      });
      expect(combatAction(book, initial, { kind: 'flee' })).toMatchObject({
        xp: 0,
        level: 1,
        statPoints: 0,
      });
      const deadly = combatBook(
        yaml.replace('attack: 0', 'attack: 100').replace('damage: 2', 'damage: 20'),
      );
      expect(combatAction(deadly, newGame(deadly, 1), { kind: 'defend' })).toMatchObject({ xp: 0 });
      expect(initial.xp).toBe(0);
    });
  });

  it('starts a game, applying effects in order and evaluating choices', () => {
    const s = newGame(book, 1);
    expect(s.scene.passageId).toBe('start');
    expect(s.scene.markdown).toContain('You have 2 gold.');
    expect(s.inventory).toEqual({ gold: 2, key: 1 });
    expect(s.scene.choices.map((c) => [c.text, c.locked])).toEqual([
      ['Open the door', false],
      ['Buy a sword', true],
      ['Get hurt', false],
    ]);
    expect(s.scene.choices[1].requirement).toBe('gold >= 5');
  });

  describe('combat', () => {
    const book = combatBook();
    it('starts combat and blocks passage actions', () => {
      const state = newGame(book, 1);
      expect(state.combat).toMatchObject({ enemy: 'goblin', hp: 20, round: 0 });
      expect(state.scene.ending).toBe(false);
      expect(() => choose(book, state, 0)).toThrow(/Finish combat/);
      expect(() => rollCheck(book, state, 0)).toThrow(/Finish combat/);
    });

    it('persists rounds and RNG without replaying effects, and leaves undo snapshots untouched', () => {
      const initial = newGame(book, 42);
      const snapshot = structuredClone(initial);
      const next = combatAction(book, initial, { kind: 'attack' });
      expect(initial).toEqual(snapshot);
      expect(next.combat!.round).toBe(1);
      expect(next.inventory.potion).toBe(2);
      expect(next.rng).not.toBe(initial.rng);
      const loaded = checkSave(book, JSON.parse(JSON.stringify(next)));
      expect(loaded).toEqual({ ok: true, state: next });
      if (!loaded.ok) throw new Error(loaded.reason.key);
      expect(combatAction(book, loaded.state, { kind: 'defend' })).toEqual(
        combatAction(book, next, { kind: 'defend' }),
      );
      expect(combatAction(book, snapshot, { kind: 'attack' })).toEqual(next);
    });

    it('heals with a consumable, clamps health and rejects unavailable items', () => {
      const state = newGame(book, 1);
      state.stats.hp = 9;
      const next = combatAction(book, state, { kind: 'item', item: 'potion' });
      expect(next.inventory.potion).toBe(1);
      expect(next.combat!.log).toContainEqual({
        round: 1,
        key: 'log.itemHealed',
        params: { item: 'Potion', amount: 1 },
      });
      expect(
        thrownMessage(() => combatAction(book, state, { kind: 'item', item: 'gold' })),
      ).toEqual({ key: 'errors.itemUnavailable', params: { reason: { key: 'item.unknown' } } });
      state.inventory.potion = 0;
      expect(
        thrownMessage(() => combatAction(book, state, { kind: 'item', item: 'potion' })).params,
      ).toEqual({ reason: { key: 'item.noneOwned' } });
    });

    it('routes victory without retaliation and preserves the outcome log', () => {
      const easy = combatBook(
        COMBAT_YAML.replace('hp: 20', 'hp: 1').replace('defense: 10', 'defense: 0'),
      );
      const next = combatAction(easy, newGame(easy, 1), { kind: 'attack' });
      expect(next.scene.passageId).toBe('win');
      expect(next.combat).toBeUndefined();
      expect(next.stats.hp).toBe(10);
      expect(next.scene.combatLog!.at(-1)).toEqual({
        round: 1,
        key: 'log.enemyDefeated',
        params: { name: 'Goblin' },
      });
      expect(next.journal.at(-1)).toMatchObject({
        kind: 'combat',
        message: { key: 'journal.defeatedEnemy', params: { name: 'Goblin' } },
      });
    });

    it('routes defeat and resolves failed and successful fleeing', () => {
      const deadly = combatBook(
        COMBAT_YAML.replace('attack: 0', 'attack: 100')
          .replace('damage: 2', 'damage: 20')
          .replace('fleeDc: 10', 'fleeDc: 100'),
      );
      // A natural 1 would fumble even at attack 100, so the enemy roll is forced high.
      const defeated = combatAction(deadly, newGame(deadly, 1), { kind: 'flee' }, 'max');
      expect(defeated.scene.passageId).toBe('lose');
      expect(defeated.stats.hp).toBe(0);
      expect(defeated.scene.combatLog).toContainEqual({
        round: 1,
        key: 'log.fleeFailed',
        params: { roll: expect.any(Number), dc: 100 },
      });
      expect(defeated.scene.combatLog!.at(-1)).toEqual({ round: 1, key: 'log.playerDefeated' });
      expect(defeated.journal.at(-1)?.message).toEqual({
        key: 'journal.defeatedBy',
        params: { names: ['Goblin'] },
      });
      const easy = combatBook(COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 0'));
      expect(combatAction(easy, newGame(easy, 1), { kind: 'flee' }).scene.passageId).toBe('escape');
      const trapped = combatBook(COMBAT_YAML, COMBAT_MD.replace(' | escape}', '}'));
      expect(() => combatAction(trapped, newGame(trapped, 1), { kind: 'flee' })).toThrow(
        /cannot flee/,
      );
    });

    it('natural 20s always hit for doubled damage dice and natural 1s always miss', () => {
      const walls = combatBook(
        COMBAT_YAML.replace('defense: 10', 'defense: 100').replace('dex: 3', 'dex: 50'),
      );
      const crit = combatAction(walls, newGame(walls, 1), { kind: 'attack' }, 'max');
      expect(crit.combat!.hp).toBe(20 - (6 + 6 + 2));
      expect(crit.stats.hp).toBe(10 - 2 * 2);
      expect(crit.combat!.log.slice(1)).toEqual([
        { round: 1, key: 'log.playerCritical', params: { hit: 22, defense: 100, damage: 14 } },
        {
          round: 1,
          key: 'log.enemyCritical',
          params: { name: 'Goblin', hit: 20, defense: 60, damage: 4 },
        },
      ]);

      const open = combatBook(
        COMBAT_YAML.replace('defense: 10', 'defense: 0').replace('attack: 0', 'attack: 100'),
      );
      const fumble = combatAction(open, newGame(open, 1), { kind: 'attack' }, 'min');
      expect(fumble.combat!.hp).toBe(20);
      expect(fumble.stats.hp).toBe(10);
      expect(fumble.combat!.log.slice(1)).toEqual([
        { round: 1, key: 'log.playerFumble', params: { hit: 3, defense: 0 } },
        { round: 1, key: 'log.enemyFumble', params: { name: 'Goblin', hit: 101, defense: 13 } },
      ]);
    });

    it('replays seeded natural 20s and 1s identically from saves', () => {
      const firstD20 = (seed: number) => createRng(newGame(book, seed).rng).int(1, 20);
      const seeds = [20, 1].map((natural) => {
        let seed = 0;
        while (firstD20(seed) !== natural) seed++;
        return seed;
      });
      const [critState, fumbleState] = seeds.map((seed) => newGame(book, seed));
      const crit = combatAction(book, critState, { kind: 'attack' });
      const rng = createRng(critState.rng);
      rng.int(1, 20);
      const damage = rng.int(1, 6) + rng.int(1, 6) + 2;
      expect(crit.combat!.hp).toBe(20 - damage);
      expect(crit.combat!.log[1]).toEqual({
        round: 1,
        key: 'log.playerCritical',
        params: { hit: 22, defense: 10, damage },
      });
      expect(combatAction(book, fumbleState, { kind: 'attack' }).combat!.log[1]).toEqual({
        round: 1,
        key: 'log.playerFumble',
        params: { hit: 3, defense: 10 },
      });
      for (const state of [critState, fumbleState]) {
        const loaded = checkSave(book, JSON.parse(JSON.stringify(state)));
        if (!loaded.ok) throw new Error(loaded.reason.key);
        expect(combatAction(book, loaded.state, { kind: 'attack' })).toEqual(
          combatAction(book, state, { kind: 'attack' }),
        );
      }
    });

    it('defending raises defense for only that round', () => {
      const state = newGame(book, 10);
      const defend = combatAction(book, state, { kind: 'defend' });
      expect(logEntries(defend.combat!.log).at(-1)?.params).toMatchObject({ defense: 18 });
      const item = combatAction(book, defend, { kind: 'item', item: 'potion' });
      expect(logEntries(item.combat!.log).at(-1)?.params).toMatchObject({ defense: 13 });
    });

    it('rejects damaged combat saves and accepts noncombat legacy saves', () => {
      const state = newGame(book, 1);
      for (const patch of [
        { hp: 0 },
        { hp: NaN },
        { enemy: 'missing' },
        { victory: 'escape' },
        { round: -1 },
        { log: [42] },
      ]) {
        expect(checkSave(book, { ...state, combat: { ...state.combat, ...patch } })).toMatchObject({
          ok: false,
        });
      }
      expect(checkSave(book, { ...state, combat: null })).toMatchObject({ ok: false });
      expect(
        checkSave(book, { ...state, scene: { ...state.scene, passageId: undefined } }),
      ).toMatchObject({ ok: false });
      expect(checkSave(book, { ...state, combat: { ...state.combat, hp: 16.5 } })).toMatchObject({
        ok: true,
        state: { combat: { hp: 16.5 } },
      });
      const legacy = newGame(testBook(), 1);
      expect(checkSave(testBook(), legacy)).toMatchObject({ ok: true });
    });

    it('loads saves and Undo snapshots whose combat logs are English text', () => {
      const fought = combatAction(book, newGame(book, 1), { kind: 'attack' }, 'min');
      const lines = ['Goblin blocks your path.', 'Round 1: Attack 3 vs 10: fumble, missed.'];
      const legacy = JSON.parse(JSON.stringify(fought));
      legacy.combat.log = lines;
      const loaded = checkSave(book, legacy);
      if (!loaded.ok) throw new Error(loaded.reason.key);
      expect(loaded.state.combat?.log).toEqual(lines);
      const next = combatAction(book, loaded.state, { kind: 'defend' }, 'min');
      expect(next.combat?.log.slice(0, 2)).toEqual(lines);
      expect(next.combat?.log[2]).toMatchObject({ round: 2, key: 'log.defended' });

      const easy = combatBook(COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 0'));
      const fled = combatAction(easy, newGame(easy, 1), { kind: 'flee' }, 'max');
      const finished = JSON.parse(JSON.stringify(fled));
      finished.scene.combatLog = [...lines, 'Round 2: Flee 20 vs 0: escaped.'];
      expect(checkSave(easy, finished)).toMatchObject({
        ok: true,
        state: { scene: { combatLog: finished.scene.combatLog } },
      });

      for (const log of [
        [{ key: 'log.unknown' }],
        [{ round: -1, key: 'log.defended' }],
        [{ round: 1, key: 'log.defended', params: { hp: {} } }],
        [{ round: 1, key: 'log.enemyDefeated', target: 1, targetName: 2 }],
      ]) {
        expect(checkSave(book, { ...fought, combat: { ...fought.combat, log } })).toEqual({
          ok: false,
          reason: { key: 'save.combat' },
        });
        expect(checkSave(easy, { ...fled, scene: { ...fled.scene, combatLog: log } })).toEqual({
          ok: false,
          reason: { key: 'save.combatLog' },
        });
      }
    });

    it('resumes legacy combat saves without manufacturing a partial combat report', () => {
      const book = combatBook(COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 0'));
      const state = combatAction(book, newGame(book, 1), { kind: 'attack' }, 'min');
      delete state.combat!.events;
      const loaded = checkSave(book, state);
      if (!loaded.ok) throw new Error(loaded.reason.key);
      const escaped = combatAction(book, loaded.state, { kind: 'flee' }, 'max');
      expect(escaped.scene.passageId).toBe('escape');
      expect(escaped.scene.combatLog?.at(-1)).toMatchObject({ round: 2, key: 'log.fleeEscaped' });
      expect(escaped.scene.combatReport).toBeUndefined();
    });

    it('migrates mid-fight saves after a book update', () => {
      const old = { ...newGame(book, 1), bookVersion: 'old' };
      const saved = {
        ...old,
        combat: { ...old.combat!, victory: 'escape', flee: undefined, hp: 20 },
      };
      const weaker = combatBook(COMBAT_YAML.replace('hp: 20', 'hp: 12'));
      const loaded = checkSave(weaker, saved);
      expect(loaded).toMatchObject({
        ok: true,
        warning: { key: 'save.bookUpdated' },
        state: { combat: { victory: 'win', flee: 'escape', hp: 12 } },
      });
      expect(checkSave(book, { ...saved, bookVersion: book.version })).toMatchObject({ ok: false });
    });

    it('clears a prior check result once combat rounds begin', () => {
      const state = {
        ...newGame(book, 1),
        scene: {
          ...newGame(book, 1).scene,
          lastRoll: { label: 'x', source: 'x', rolls: [], success: true },
        },
      };
      expect(combatAction(book, state, { kind: 'defend' }).scene.lastRoll).toBeUndefined();
    });

    it('honors conditional encounters and prevents zero-health defeat loops', () => {
      const conditional = combatBook(
        COMBAT_YAML,
        COMBAT_MD.replace(
          '{combat: goblin -> win | lose | escape}',
          '{if: hp < 5}{combat: goblin -> win | lose | escape}{/if}',
        ),
      );
      expect(newGame(conditional, 1).combat).toBeUndefined();
      const loop = combatBook(
        COMBAT_YAML.replace('default: 10', 'default: 0'),
        COMBAT_MD.replace('win | lose | escape}', 'win | fight | escape}'),
      );
      expect(() => newGame(loop, 1)).toThrow(/defeat passages form a loop/);
    });
  });

  it('follows choices, sets flags and renders conditional text', () => {
    const door = choose(book, newGame(book, 1), 0);
    expect(door.flags.opened).toBe(true);
    expect(door.scene.markdown).toBe('Opened.');
    const back = choose(book, door, choiceId(door, 'Back'));
    expect(back.scene.choices.some((c) => c.text === 'Secret path')).toBe(true);
    expect(back.visited.start).toBe(2);
  });

  it('refuses locked choices', () => {
    const s = newGame(book, 1);
    expect(() => choose(book, s, choiceId(s, 'Buy a sword'))).toThrow(/locked/);
  });

  it('rolls checks and branches on the result', () => {
    const s = newGame(book, 1);
    const won = rollCheck(book, s, checkId(s, 'Leap the gap'));
    expect(won.scene.passageId).toBe('win');
    expect(won.scene.lastRoll).toMatchObject({ success: true, op: '>=', right: 4 });
    expect(won.scene.lastRoll!.rolls).toHaveLength(1);
    expect(won.scene.lastRoll!.left).toBe(3 + won.scene.lastRoll!.rolls[0].total);
    expect(won.scene.ending).toBe(true);
    expect(rollCheck(book, s, checkId(s, 'Impossible')).scene.passageId).toBe('lose');
  });

  it('is deterministic for a given seed', () => {
    const a = rollCheck(book, newGame(book, 99), 0).scene.lastRoll;
    const b = rollCheck(book, newGame(book, 99), 0).scene.lastRoll;
    expect(a).toEqual(b);
  });

  it('clamps stats and fires triggers', () => {
    const s = newGame(book, 1);
    const hurt = choose(book, s, choiceId(s, 'Get hurt'));
    expect(hurt.stats.hp).toBe(0);
    expect(hurt.scene.passageId).toBe('dead');
    expect(hurt.scene.ending).toBe(true);
  });

  it('round-trips saves and rejects incompatible ones', () => {
    const s = choose(book, newGame(book, 1), 0);
    const loaded = checkSave(book, JSON.parse(JSON.stringify(s)));
    expect(loaded).toEqual({ ok: true, state: s });
    expect(checkSave(book, { ...s, bookSlug: 'other' })).toMatchObject({ ok: false });
    expect(checkSave(book, { ...s, scene: { ...s.scene, passageId: 'gone' } })).toMatchObject({
      ok: false,
    });
    expect(checkSave(book, 'nonsense')).toMatchObject({ ok: false });
    expect(checkSave(book, { ...s, bookVersion: 'old' })).toMatchObject({
      ok: true,
      warning: { key: 'save.bookUpdated' },
    });
    expect(checkSave(book, { ...s, bookSlug: 'other' })).toEqual({
      ok: false,
      reason: { key: 'save.differentBook', params: { book: 'other' } },
    });
  });

  it('rejects a saved turn that is not a non-negative whole number, as the journal copies it', () => {
    const s = choose(book, newGame(book, 1), 0);
    for (const turn of [-1, 1.5, JSON.parse('1e400'), '3'])
      expect(checkSave(book, { ...s, turn })).toEqual({
        ok: false,
        reason: { key: 'save.damaged' },
      });
    const legacy: Partial<GameState> = structuredClone(s);
    delete legacy.turn;
    expect(checkSave(book, legacy)).toMatchObject({ ok: true, state: { turn: 0 } });
  });
});
