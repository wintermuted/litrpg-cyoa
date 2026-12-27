import { describe, expect, it } from 'vitest';
import { newGame } from './engine';
import {
  compileFixture,
  COMBAT_MD,
  COMBAT_YAML,
  LEARNING_MD,
  LEARNING_YAML,
  SKILLS_YAML,
  TEST_MD,
  TEST_YAML,
} from './testFixtures';

const errorsFor = (md: string, yaml = TEST_YAML) => compileFixture(yaml, md).errors.join('\n');

describe('book compiler', () => {
  it('accepts bundled cover IDs without changing the book save version', () => {
    const result = compileFixture(`cover: { artwork: moonrise }\n${TEST_YAML}`, TEST_MD);
    expect(result.errors).toEqual([]);
    expect(result.book?.cover.artwork).toBe('moonrise');
    expect(result.book?.version).toBe(compileFixture().book?.version);

    const invalid = compileFixture(`cover: { artwork: ../moonrise }\n${TEST_YAML}`, TEST_MD);
    expect(invalid.book).toBeUndefined();
    expect(invalid.errors.join('\n')).toContain("'cover.artwork' must be a lowercase artwork ID");
  });

  it('keeps catalog metadata separate from the book save version', () => {
    const untagged = compileFixture().book;
    const result = compileFixture(
      `catalog: { genres: [mystery, dark-fantasy], length: short, difficulty: easy }\n${TEST_YAML}`,
      TEST_MD,
    );
    expect(result.errors).toEqual([]);
    expect(untagged?.catalog).toBeUndefined();
    expect(result.book?.catalog).toEqual({
      genres: ['mystery', 'dark-fantasy'],
      length: 'short',
      difficulty: 'easy',
    });
    expect(result.book?.version).toBe(untagged?.version);
  });

  it.each([
    ['null', "'catalog' must be a mapping"],
    ['{ genres: mystery }', "'catalog.genres' must be a list"],
    ['{ genres: [Dark-Fantasy] }', "'catalog.genres' must be a list"],
    ['{ genres: [mystery, mystery] }', "'catalog.genres' must not contain duplicate tags"],
    ['{ length: 10 }', "'catalog.length' must be one of"],
    ['{ difficulty: null }', "'catalog.difficulty' must be one of"],
    ['{ genre: [mystery] }', "Unknown catalog field 'genre'"],
  ])('rejects malformed catalog metadata %s', (catalog, message) => {
    const result = compileFixture(`catalog: ${catalog}\n${TEST_YAML}`, TEST_MD);
    expect(result.book).toBeUndefined();
    expect(result.errors.join('\n')).toContain(`test-book/book.yaml: ${message}`);
  });

  it('defaults the audience to general without changing the saved book version', () => {
    const defaultBook = compileFixture().book;
    expect(defaultBook?.audience).toBe('general');
    for (const audience of ['general', 'kids']) {
      const { book, errors } = compileFixture(`audience: ${audience}\n${TEST_YAML}`, TEST_MD);
      expect(errors).toEqual([]);
      expect(book?.audience).toBe(audience);
      expect(book?.version).toBe(defaultBook?.version);
    }
  });

  it.each(['teen', 'null', 'true', '[kids]'])('rejects audience %s at the YAML key', (value) => {
    const result = compileFixture(`# Book settings\n'audience': ${value}\n${TEST_YAML}`, TEST_MD);
    expect(result.book).toBeUndefined();
    expect(result.errors).toEqual([
      "test-book/book.yaml:2: 'audience' must be 'general' or 'kids'",
    ]);
  });

  it('reports exact learning directive locations for unknown targets and conflicting actions', () => {
    expect(compileFixture(LEARNING_YAML, LEARNING_MD).errors).toEqual([]);
    expect(errorsFor(LEARNING_MD.replace('-> garden', '-> nowhere'), LEARNING_YAML)).toContain(
      "story.md:3 (start): Learning interaction goes to unknown passage 'nowhere'",
    );
    expect(errorsFor(LEARNING_MD.replace('spell: cat', 'spell:'), LEARNING_YAML)).toContain(
      'story.md:3: Spell needs a target word',
    );
    expect(errorsFor(LEARNING_MD, `${LEARNING_YAML}  start: Starting Gate\n`)).toContain(
      "story.md:3 (start): Ending 'start' cannot contain a learning interaction",
    );
    const spell = LEARNING_MD.split('\n')[2];
    expect(
      errorsFor(
        LEARNING_MD.replace(spell, `${spell}\n{if: false}\n${spell}\n{/if}`),
        LEARNING_YAML,
      ),
    ).toContain('story.md:5 (start): Only one learning interaction');
    for (const action of [
      '[[Walk -> garden]]',
      '{check: true -> garden | shore}',
      '{combat: guard -> garden | shore}',
      '{shop: merchant}',
    ])
      expect(
        errorsFor(
          LEARNING_MD.replace(spell, `${spell}\n{if: false}\n${action}\n{/if}`),
          LEARNING_YAML,
        ),
      ).toContain('story.md:3 (start): Learning interactions cannot share a passage');
  });

  it('accepts the read-only kids skill level only in kids books', () => {
    const yaml = `audience: kids\n${TEST_YAML}`;
    const story = TEST_MD.replace('if: opened', 'if: kids.skillLevel == "level-1"');
    expect(compileFixture(yaml, story).errors).toEqual([]);
    expect(errorsFor(story)).toContain("Unknown reference 'kids.skillLevel'");
    expect(errorsFor(story.replace('kids.skillLevel', 'kids.age'), yaml)).toContain(
      "Unknown reference 'kids.age'",
    );
    expect(errorsFor(story.replace('| if:', '| req:'), yaml)).toContain(
      "Unknown reference 'kids.skillLevel'",
    );
    expect(errorsFor(`${TEST_MD}\n{set: kids.skillLevel = "level-2"}`, yaml)).toContain(
      "Can't set 'kids.skillLevel'",
    );
  });

  it('compiles skill effects and rejects invalid skill settings or grants', () => {
    const yaml = COMBAT_YAML + SKILLS_YAML;
    const { book, errors } = compileFixture(yaml, COMBAT_MD);
    expect(errors).toEqual([]);
    expect(book?.skills?.map(({ effect }) => effect)).toEqual([
      { kind: 'strike', attackBonus: 2, damageBonus: 3 },
      { kind: 'buff', status: { kind: 'fortified', rounds: 2, amount: 3 } },
      { kind: 'inflict', status: { kind: 'stun', rounds: 1 } },
    ]);
    expect(book?.origins?.[0].skills).toEqual(['cleave', 'brace']);
    expect(book?.leveling?.skills).toEqual({ 2: ['daze', 'cleave'] });
    for (const [from, to, error] of [
      ['cooldown: 1', 'cooldown: 0', '.cooldown'],
      ['usesPerFight: 2', 'usesPerFight: 0.5', '.usesPerFight'],
      ['damageBonus: 3', 'damageBonus: -3', 'non-negative whole bonuses'],
      ['kind: inflict, status: stun', 'kind: inflict, status: fortified', 'timed enemy debuff'],
      ['status: stun, rounds: 1', 'status: stun, rounds: 1, amount: 2', "unknown field 'amount'"],
      ['[cleave, brace]', '[cleave, missing]', 'origins.guard.skills'],
      ['[cleave, brace]', '[cleave, cleave]', 'origins.guard.skills'],
      ['{ 2: [daze, cleave] }', '{ 4: [daze, cleave] }', 'invalid level'],
    ])
      expect(errorsFor(COMBAT_MD, yaml.replace(from, to))).toContain(error);
  });

  it('accepts a heal or a non-empty effect list and rejects ambiguous or invalid effects', () => {
    const yaml = COMBAT_YAML + SKILLS_YAML;
    const strike = 'effect: { kind: strike, attackBonus: 2, damageBonus: 3 }';
    const heal = '{ kind: heal, amount: 4 }';
    const combo = `effects: [${heal}, { kind: strike, element: frost }]`;
    expect(
      compileFixture(yaml.replace(strike, `effect: ${heal}`), COMBAT_MD).book?.skills?.[0],
    ).toMatchObject({ effect: { kind: 'heal', amount: 4 } });
    expect(compileFixture(yaml.replace(strike, combo), COMBAT_MD).book?.skills?.[0]).toMatchObject({
      effects: [
        { kind: 'heal', amount: 4 },
        { kind: 'strike', attackBonus: 0, damageBonus: 0, element: 'frost' },
      ],
    });

    for (const [invalid, error] of [
      ['', 'exactly one of effect or effects'],
      [`${strike}\n    ${combo}`, 'exactly one of effect or effects'],
      ['effects: []', 'non-empty list'],
      ['effects: null', 'non-empty list'],
      ['effects: [null]', '.effects[0] must be a mapping'],
      ['effect: { kind: heal, amount: 0 }', '.amount must be a positive whole number'],
      [
        'effects: [{ kind: strike, damageBonus: 1 }, { kind: strike, element: frost }]',
        'one strike',
      ],
      ['effect: { kind: strike, damageBonus: null, element: frost }', 'non-negative whole bonuses'],
      [
        'effects: [{ kind: strike, attackBonus: "2", damageBonus: 3 }]',
        'non-negative whole bonuses',
      ],
    ])
      expect(errorsFor(COMBAT_MD, yaml.replace(strike, invalid))).toContain(error);

    for (const id of ['__proto__', 'constructor', 'prototype']) {
      expect(errorsFor(COMBAT_MD, yaml.replace('  cleave:', `  ${id}:`))).toContain(
        `Invalid skill id '${id}'`,
      );
    }
  });

  it('compiles merchants and validates prices, currency, stock and passage shop directives', () => {
    const merchants = `
merchants:
  trader:
    name: Trader
    currency: gold
    inventory:
      key: { price: 2, buyBack: 1, stock: 3 }
`;
    const yaml = TEST_YAML + merchants;
    const md = TEST_MD.replace('Shop.', '{shop: trader}');
    expect(compileFixture(yaml, md).book?.merchants).toEqual([
      {
        id: 'trader',
        name: 'Trader',
        currency: 'gold',
        inventory: [{ item: 'key', price: 2, buyBack: 1, stock: 3 }],
      },
    ]);
    for (const [from, to] of [
      ['currency: gold', 'currency: missing'],
      ['key: { price', 'gold: { price'],
      ['key: { price', 'missing: { price'],
      ['price: 2', 'price: -1'],
      ['price: 2', 'price: 1.5'],
      ['price: 2', 'price: "2"'],
      ['price: 2', 'price: 9007199254740992'],
      ['price: 2, ', ''],
      ['buyBack: 1', 'buyBack: 3'],
      ['stock: 3', 'stock: -1'],
      ['stock: 3', 'stock: 0.5'],
      ['trader:', 'constructor:'],
    ])
      expect(
        compileFixture(yaml.replace(from, to), md).errors.length,
        `${from} -> ${to}`,
      ).toBeGreaterThan(0);
    expect(errorsFor(md.replace('{shop: trader}', '{shop: missing}'), yaml)).toContain(
      'Unknown merchant',
    );
    expect(errorsFor(md.replace('{shop: trader}', '{shop: bad-id}'), yaml)).toContain('Shop needs');
    expect(
      errorsFor(md.replace('{shop: trader}', '{shop: trader}\n{shop: trader}'), yaml),
    ).toContain('Only one shop');
    expect(errorsFor(md, yaml + '\nendings: { shop: Market }')).toContain('cannot contain');
    const combatYaml =
      COMBAT_YAML + '\nmerchants:\n  trader:\n    currency: potion\n    inventory: { }';
    expect(errorsFor(COMBAT_MD.replace('{give: potion}', '{shop: trader}'), combatYaml)).toContain(
      'Shops and combat',
    );
    expect(compileFixture(yaml.replace('stock: 3', 'stock: 0'), md).errors).toEqual([]);
  });

  it('validates leveling settings, XP directives and reserved names', () => {
    const settings = '\nleveling:\n  thresholds: [0, 25, 75]\n  pointsPerLevel: 2\n';
    const md = TEST_MD.replace('You have {{gold}} gold.', '{xp: +25}\nLevel {{level}}, XP {{xp}}.');
    expect(compileFixture(TEST_YAML + settings, md).errors).toEqual([]);
    expect(errorsFor(md)).toContain('XP awards require leveling settings');
    for (const thresholds of [
      '[25, 75]',
      '[0]',
      '[0, 25, 25]',
      '[0, -1]',
      '[0, 1.5]',
      '[0, nope]',
      'null',
    ]) {
      expect(errorsFor(md, TEST_YAML + settings.replace('[0, 25, 75]', thresholds))).toContain(
        'leveling.thresholds',
      );
    }
    for (const points of ['-1', '1.5', 'nope']) {
      expect(
        errorsFor(
          md,
          TEST_YAML + settings.replace('pointsPerLevel: 2', `pointsPerLevel: ${points}`),
        ),
      ).toContain('leveling.pointsPerLevel');
    }
    for (const amount of ['-1', '1.5', 'unknown', '', 'true', '"25"', '1 - 2']) {
      expect(
        compileFixture(TEST_YAML + settings, md.replace('+25', amount)).errors.length,
      ).toBeGreaterThan(0);
    }
    expect(errorsFor(md.replace('{xp: +25}', '{set: xp = 25}'), TEST_YAML + settings)).toContain(
      'reserved word',
    );
    expect(errorsFor(TEST_MD, TEST_YAML.replace('dex: 3', 'xp: 3'))).toContain('reserved word');
    expect(
      compileFixture(TEST_YAML + settings.replace('pointsPerLevel: 2', 'pointsPerLevel: 0'), md)
        .errors,
    ).toEqual([]);
  });

  it('rejects ids that expressions read as dice rolls', () => {
    // `{if: d20}` reads as a roll of a d20, never as the flag.
    const md = TEST_MD.replace('{set: opened = true}', '{set: d20 = true}');
    expect(compileFixture(TEST_YAML, md.replace('{if: opened}', '{if: d20}')).errors).toEqual([
      "test-book/story.md:13: 'd20' reads as a dice roll and can't be used as a flag",
    ]);
    const yaml = TEST_YAML.replace('dex: 3', 'dex: 3\n  d6: 3\n  d6x: 1')
      .replace('gold: Gold', 'gold: Gold\n  d4: Dice bag\n  dd4: Bag')
      .replace('opened: false', 'opened: false\n  d8: false\n  D8: false');
    expect(compileFixture(yaml).errors).toEqual([
      "test-book/book.yaml: 'd6' reads as a dice roll and can't be used as a stat id",
      "test-book/book.yaml: 'd4' reads as a dice roll and can't be used as an item id",
      "test-book/book.yaml: 'd8' reads as a dice roll and can't be used as a flag id",
    ]);
  });

  it('validates enemy XP and requires leveling configuration', () => {
    const yaml = COMBAT_YAML.replace('fleeDc: 10', 'fleeDc: 10, xp: 25');
    const settings = '\nleveling: { thresholds: [0, 25], pointsPerLevel: 1 }';
    expect(compileFixture(yaml + settings, COMBAT_MD).errors).toEqual([]);
    expect(compileFixture(yaml, COMBAT_MD).errors.join('\n')).toContain(
      'XP requires leveling settings',
    );
    expect(
      compileFixture(yaml.replace('xp: 25', 'xp: -1') + settings, COMBAT_MD).errors.join('\n'),
    ).toContain('xp must be a non-negative whole number');
  });

  it('compiles a valid book', () => {
    const out = compileFixture();
    expect(out.errors).toEqual([]);
    expect(out.book).toMatchObject({ slug: 'test-book', title: 'Test Book', start: 'start' });
    expect(Object.keys(out.book!.passages)).toHaveLength(8);
    expect(out.book!.version).toMatch(/^[0-9a-f]{8}$/);
  });

  it('accepts local portraits as book art without adding them to saves', () => {
    const yaml = `${COMBAT_YAML}\nplayer: { name: Wren, portrait: portraits/wren.webp }\n`.replace(
      'fleeDc: 10',
      'fleeDc: 10, portrait: portraits/goblin.webp',
    );
    const { book, errors } = compileFixture(yaml, COMBAT_MD);
    if (!book) throw new Error(errors.join('\n'));
    expect(book.player.portrait).toBe('portraits/wren.webp');
    expect(book.enemies[0].portrait).toBe('portraits/goblin.webp');
    expect(newGame(book, 1).player).toEqual({ name: 'Wren' });

    const bad = yaml
      .replace('portraits/wren.webp', 'https://example.com/wren.webp')
      .replace('portraits/goblin.webp', '../goblin.webp');
    expect(errorsFor(COMBAT_MD, bad)).toContain("'player.portrait' must be a relative");
    expect(errorsFor(COMBAT_MD, bad)).toContain("'enemies.goblin.portrait' must be a relative");
  });

  it('rejects invalid origin overrides, equipment modifiers and ending passages', () => {
    const yaml =
      TEST_YAML.replace(
        'key: Brass key',
        'key: { name: Brass key, equip: { hp: 1, dex: nope, wits: 2 } }',
      ) +
      `
origins:
  scout:
    name: Scout
    description: Finds a way.
    stats: { hp: 9, strength: 3 }
    inventory: { key: -1, compass: 1 }
endings: { start: Just Beginning, missing: Vanished, win: "" }
`;
    const errors = errorsFor(TEST_MD, yaml);
    for (const message of [
      "cannot modify stat 'hp'",
      "modifier for 'dex' must be a nonzero whole number",
      "cannot modify stat 'wits'",
      "starting value for stat 'hp'",
      "starting value for stat 'strength'",
      "starting count for item 'key'",
      "starting count for item 'compass'",
      "Ending 'start' cannot contain choices, checks, combat or shops",
      "Ending 'missing' needs an existing passage",
      "Ending 'win' needs an existing passage and a non-empty title",
    ]) {
      expect(errors).toContain(message);
    }
  });

  it('compiles optional audio without changing the book version', () => {
    const plain = compileFixture().book!;
    const yaml = `${TEST_YAML}\naudio:\n  music: tomb-ambience\n  combat: none\n  passages: { door: beach-tide, win: none }\n`;
    const scored = compileFixture(yaml).book!;
    expect(scored.audio).toEqual({
      music: 'tomb-ambience',
      combat: null,
      passages: { door: 'beach-tide', win: null },
    });
    expect(scored.version).toBe(plain.version);
    const errors = errorsFor(
      TEST_MD,
      `${TEST_YAML}\naudio:\n  music: Bad_Track\n  volume: 3\n  passages: { nowhere: tomb }\n`,
    );
    for (const message of [
      "'audio.music' must be a track id or 'none'",
      "Unknown audio setting 'volume'",
      "audio.passages: unknown passage 'nowhere'",
    ])
      expect(errors).toContain(message);
  });

  it('reports broken links, unknown references and unreachable passages', () => {
    const errors = errorsFor(
      `${TEST_MD}\n## orphan\n[[Go -> nowhere]]\n{give: sword}\n{stat: mana +1}\n{if: mystery}x{/if}\n{check: has(shield) -> win | missing}`,
    );
    expect(errors).toContain("unknown passage 'nowhere'");
    expect(errors).toContain("Unknown item 'sword'");
    expect(errors).toContain("Unknown stat 'mana'");
    expect(errors).toContain("Unknown name 'mystery'");
    expect(errors).toContain("Unknown item 'shield'");
    expect(errors).toContain("Check goes to unknown passage 'missing'");
    expect(errors).toContain("Passage 'orphan' can't be reached");
  });

  it('reports syntax errors with file and line', () => {
    expect(errorsFor(TEST_MD.replace('[[Get hurt -> hurt]]', '[[Get hurt]]'))).toMatch(
      /story\.md:11: Choice "\[\[Get hurt\]\]"/,
    );
  });

  it('reports duplicate passages', () => {
    expect(errorsFor(`${TEST_MD}\n## win\nAgain`)).toContain("Duplicate passage 'win'");
  });

  it('validates book.yaml', () => {
    const yaml = TEST_YAML.replace('start: start', 'start: nope').replace(
      'if: hp <= 0',
      'if: hp <= 1d6',
    );
    const errors = errorsFor(TEST_MD, yaml);
    expect(errors).toContain("Start passage 'nope' does not exist");
    expect(errors).toContain('Dice rolls are not allowed here');
    expect(errorsFor(TEST_MD, TEST_YAML.replace('dex: 3', 'dex: 3\n  key: 1'))).toContain(
      "'key' is used as both a stat and a item",
    );
  });

  it('validates combat ids, outcomes, stat blocks and reachability', () => {
    const compile = (yaml = COMBAT_YAML, md = COMBAT_MD) =>
      compileFixture(yaml, md).errors.join('\n');
    expect(compile()).toBe('');
    expect(
      compile(
        COMBAT_YAML,
        COMBAT_MD.replace('[[Leave -> escape]]', '').replace('{check: 1d6 > 0 -> win | lose}', ''),
      ),
    ).toBe('');
    expect(compile(COMBAT_YAML, COMBAT_MD.replace('combat: goblin', 'combat: dragon'))).toContain(
      "Unknown enemy 'dragon'",
    );
    expect(
      compile(COMBAT_YAML, COMBAT_MD.replace('win | lose | escape}', 'absent | lose | escape}')),
    ).toContain("Combat goes to unknown passage 'absent'");
    expect(
      compile(COMBAT_YAML, COMBAT_MD.replace('win | lose | escape}', 'toString | lose | escape}')),
    ).toContain("Combat goes to unknown passage 'toString'");
    expect(compile(COMBAT_YAML.replace('hp: 20', 'hp: -1'))).toContain(
      'hp must be a positive whole number',
    );
    expect(compile(COMBAT_YAML.replace('heal: 4', 'heal: 0'))).toContain(
      'heal must be a positive whole number',
    );
    expect(compile(COMBAT_YAML.replace('defense: 10', 'defense: nope'))).toContain(
      'defense must be a non-negative whole number',
    );
    expect(compile(COMBAT_YAML.replace('  hp: { default: 10, min: 0, max: 10 }\n', ''))).toContain(
      "require an 'hp' stat",
    );
    expect(
      compile(
        COMBAT_YAML,
        COMBAT_MD.replace('[[Leave -> escape]]', '{combat: goblin -> win | lose}'),
      ),
    ).toContain('Only one combat');
    expect(
      compile(
        COMBAT_YAML,
        COMBAT_MD.replace('combat: goblin -> win | lose | escape}', 'combat: goblin -> win}'),
      ),
    ).toContain('Combat needs');
    expect(compile(COMBAT_YAML, '## fight\n{combat: goblin -> win | lose')).toContain(
      'Unclosed directive',
    );
  });

  it('compiles ordered combat groups, including repeated enemy ids', () => {
    const markdown = COMBAT_MD.replace(
      '{combat: goblin -> win | lose | escape}',
      '{combat: goblin + goblin -> win | lose | escape}',
    );
    const { book, errors } = compileFixture(COMBAT_YAML, markdown);
    expect(errors).toEqual([]);
    const combat = book?.passages.fight.body.find((node) => node.kind === 'combat');
    expect(combat).toMatchObject({
      kind: 'combat',
      combat: { enemy: 'goblin', enemyGroup: ['goblin'] },
    });
    expect(
      compileFixture(
        COMBAT_YAML,
        markdown.replace('goblin + goblin', 'goblin + missing'),
      ).errors.join('\n'),
    ).toContain("Unknown enemy 'missing'");
    expect(
      compileFixture(
        COMBAT_YAML,
        markdown.replace(
          'goblin + goblin',
          'goblin + goblin + goblin + goblin + goblin + goblin + goblin + goblin + goblin',
        ),
      ).errors.join('\n'),
    ).toContain('at most 8 enemies');
  });
});
