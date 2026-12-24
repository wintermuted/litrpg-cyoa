import {
  copyFileSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  campaignConsequences,
  campaignFinished,
  checkSave,
  checkCoverage,
  choose,
  combatAction,
  commitAdventure,
  continueLearning,
  journalView,
  newCampaign,
  newGame,
  rollCheck,
  setEquipment,
  startAdventure,
  submitLearningAnswer,
  trade,
  updateAdventure,
  type CampaignSave,
  type GameState,
} from '@litrpg-cyoa/engine';
import { compileBooks, compileCampaigns } from './compileBooks';

const publicDir = fileURLToPath(new URL('../../public', import.meta.url));
const booksDir = fileURLToPath(new URL('../../../../books', import.meta.url));

// The compilers' errors and warnings stay English because only the build shows them, in the
// terminal and Vite's dev overlay. A page that compiles books in the browser would show them to
// readers, so it would need message keys first.
it('runs the book and campaign compilers only in the build', () => {
  const srcDir = fileURLToPath(new URL('..', import.meta.url));
  const compiler = /\b(?:compileBook|compileCampaign|compileBestiary|parsePassages|parseBody)\b/;
  const callers = readdirSync(srcDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
    .map((entry) => relative(srcDir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .filter((file) => !file.startsWith('build/'))
    .filter((file) => compiler.test(readFileSync(join(srcDir, file), 'utf8')));
  expect(callers).toEqual([]);
});

it('validates cover bitmaps in the supplied public directory', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cyoa-cover-'));
  try {
    const bookDir = join(dir, 'trail');
    mkdirSync(bookDir);
    writeFileSync(join(bookDir, 'story.md'), '## start\nYou found the trail.');
    writeFileSync(
      join(bookDir, 'book.yaml'),
      'title: Trail\nstart: start\ncover: { artwork: no-such-cover }\n',
    );
    const assets = join(dir, 'assets');
    expect(compileBooks(dir, assets)).toMatchObject({
      books: [],
      errors: ["trail/book.yaml: 'cover.artwork' names missing bitmap 'no-such-cover.webp'"],
    });
    const covers = join(assets, 'covers');
    mkdirSync(covers, { recursive: true });
    copyFileSync(join(publicDir, 'covers', 'moonrise.webp'), join(covers, 'no-such-cover.webp'));
    expect(compileBooks(dir, assets)).toMatchObject({
      books: [{ slug: 'trail', cover: { artwork: 'no-such-cover' } }],
      errors: [],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it('preserves kids metadata and reports an invalid audience with its source location', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cyoa-audience-'));
  try {
    const bookDir = join(dir, 'little-trail');
    mkdirSync(bookDir);
    const metadata = join(bookDir, 'book.yaml');
    writeFileSync(join(bookDir, 'story.md'), '## start\nYou found the trail.');
    writeFileSync(metadata, 'title: Little Trail\nstart: start\naudience: kids\n');
    expect(compileBooks(dir, publicDir)).toMatchObject({
      books: [{ slug: 'little-trail', audience: 'kids' }],
      errors: [],
    });
    writeFileSync(metadata, 'title: Little Trail\nstart: start\naudience: anyone\n');
    expect(compileBooks(dir, publicDir)).toMatchObject({
      books: [],
      errors: ["little-trail/book.yaml:3: 'audience' must be 'general' or 'kids'"],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('bundled books', () => {
  const result = compileBooks(booksDir, publicDir);

  it('compile without errors', () => {
    expect(result.errors).toEqual([]);
    expect(result.books.length).toBeGreaterThan(0);
  });

  it('loads the shared bestiary and preserves the Vault goblin story encounter at level 1', () => {
    expect(result.files.some((file) => file.endsWith('bestiary.yaml'))).toBe(true);
    expect(result.stockEnemies.map((enemy) => enemy.id)).toContain('cave_rat');
    expect(result.books.find((book) => book.slug === 'sunken-vault')?.enemies[0]).toMatchObject({
      id: 'goblin',
      level: 1,
      hp: 8,
      attack: 2,
      defense: 11,
      damage: 2,
      fleeDc: 10,
      xp: 50,
    });
  });

  it('covers bundled endings without witnessing soft-locks', () => {
    // Campaign-only books depend on carried-over values; they're covered from campaign starts below.
    for (const book of result.books.filter((entry) => !entry.campaignOnly)) {
      const reports =
        book.slug === 'lantern-library'
          ? [checkCoverage(book), checkCoverage({ ...book, kidsSkillLevel: 'level-2' })]
          : [checkCoverage(book)];
      for (const report of reports) {
        expect(report.softLocks, book.slug).toEqual([]);
        expect(report.uncoveredEndings, book.slug).toEqual([]);
      }
      const uncovered = reports[0].uncoveredChoices.filter((choice) =>
        reports.every((report) =>
          report.uncoveredChoices.some(
            (other) =>
              other.passage === choice.passage &&
              other.target === choice.target &&
              other.text === choice.text,
          ),
        ),
      );
      expect(uncovered, book.slug).toEqual([]);
    }
  }, 30000);

  it('can be started and played', () => {
    const book = result.books.find((b) => b.slug === 'sunken-vault')!;
    const s = newGame(book, 1);
    expect(s.scene.markdown).toContain('Wren');
    const pews = choose(book, s, s.scene.choices.find((c) => c.target === 'pews')!.id);
    expect(pews.inventory.lockpick).toBe(1);
  });

  it.each([
    {
      level: 'level-1' as const,
      search: 'reading_bench',
      spellPassage: 'map_drawer',
      word: 'map',
      mathPassage: 'map_beads',
      max: 5,
      count: 3,
    },
    {
      level: 'level-2' as const,
      search: 'puppet_stage',
      spellPassage: 'brass_gate',
      word: 'bag',
      mathPassage: 'wall_stars',
      max: 10,
      count: 6,
    },
  ])('routes Lantern Library readers by $level and keeps both endings reachable', (route) => {
    const book = {
      ...result.books.find((entry) => entry.slug === 'lantern-library')!,
      kidsSkillLevel: route.level,
    };
    expect(book.audience).toBe('kids');
    const start = newGame(book, 1);
    const move = (state: GameState, target: string) =>
      choose(book, state, state.scene.choices.find((choice) => choice.target === target)!.id);
    const sign = move(start, 'fox_sign');
    const signFixed = submitLearningAnswer(book, submitLearningAnswer(book, sign, 'neh'), 'hen');
    let lantern = move(move(signFixed, route.search), 'lantern');
    for (let attempt = 0; attempt < 3; attempt++) {
      lantern = submitLearningAnswer(book, lantern, 4);
    }
    const lit = continueLearning(book, lantern);
    expect(lit.scene.choices.map(({ target }) => target)).toEqual([route.spellPassage]);
    const spell = move(lit, route.spellPassage);
    const math = move(submitLearningAnswer(book, spell, route.word), route.mathPassage);
    expect(math.scene.learning).toMatchObject({ kind: 'math', operator: '-', max: route.max });
    const paths = submitLearningAnswer(book, math, route.count);
    for (const target of ['window_nook', 'cushion_fort']) {
      const ending = move(paths, target);
      expect(ending.scene.passageId).toBe(target);
      expect(ending.scene.ending).toBe(true);
      expect(ending.stats).toEqual(start.stats);
    }
  });

  it('trades at the Sunken Vault merchant without selling the ending-critical chalice', () => {
    const book = result.books.find((entry) => entry.slug === 'sunken-vault')!;
    const start = newGame(book, 1, 'smuggler');
    const shop = choose(
      book,
      start,
      start.scene.choices.find((choice) => choice.target === 'merchant')!.id,
    );
    const bought = trade(book, shop, 'buy', 'gauntlet');
    const sold = trade(book, setEquipment(book, bought, 'gauntlet'), 'sell', 'gauntlet');
    expect(sold.inventory.gold).toBe(3);
    expect(sold.equipment).toBeUndefined();
    expect(() => trade(book, sold, 'sell', 'chalice')).toThrow('not available');
    expect(checkSave(book, JSON.parse(JSON.stringify(sold)))).toEqual({ ok: true, state: sold });
  });

  it('opens a different route and carry-in for each Sunken Vault origin', () => {
    const book = result.books.find((entry) => entry.slug === 'sunken-vault')!;
    const smuggler = newGame(book, 1, 'smuggler');
    const scholar = newGame(book, 1, 'scholar');
    const delver = newGame(book, 1, 'delver');
    const move = (state: GameState, target: string) =>
      choose(book, state, state.scene.choices.find((choice) => choice.target === target)!.id);

    expect(move(move(smuggler, 'smuggler_chute'), 'landing').inventory.lockpick).toBe(1);
    expect(move(move(scholar, 'guard'), 'charter_passage').flags.guard_bribed).toBe(true);
    expect(scholar.inventory.charter).toBe(1);
    const landing = move(move(smuggler, 'smuggler_chute'), 'landing');
    expect(landing.scene.choices.some((choice) => choice.target === 'delver_climb')).toBe(false);
    const down = move(move(move(move(delver, 'guard'), 'bribe'), 'stairs'), 'landing');
    expect(move(move(down, 'delver_climb'), 'rubble_ok').inventory.rope).toBe(1);
    expect(checkSave(book, JSON.parse(JSON.stringify(delver)))).toEqual({
      ok: true,
      state: delver,
    });
  });

  it('makes the gauntlet useful at the vault and risky at the exit; all three endings are reachable', () => {
    const book = result.books.find((entry) => entry.slug === 'sunken-vault')!;
    const move = (state: GameState, target: string) =>
      choose(book, state, state.scene.choices.find((choice) => choice.target === target)!.id);
    const start = newGame(book, 1, 'smuggler');
    const landing = move(move(start, 'smuggler_chute'), 'landing');
    const rubble = rollCheck(book, move(landing, 'rubble'), 0, 'max');
    const door = move(rubble, 'vault_door');
    expect(door.scene.choices.find((choice) => choice.target === 'forced')?.locked).toBe(true);
    const fight = move(move(setEquipment(book, door, 'gauntlet'), 'forced'), 'vault');
    expect(() => setEquipment(book, fight)).toThrow('during combat');

    const treasure = combatAction(book, fight, { kind: 'attack' }, 'max');
    const ascent = move(treasure, 'ascent');
    const confronted = rollCheck(book, ascent, 0, 3);
    expect(confronted.scene.passageId).toBe('confronted');
    const returnChalice = move(confronted, 'return_chalice');
    expect(returnChalice.inventory.chalice).toBe(0);
    const escape = rollCheck(book, setEquipment(book, ascent), 0, 3);
    expect(escape.scene.passageId).toBe('escape');

    let defeat = fight;
    for (let round = 0; round < 5 && defeat.combat; round++)
      defeat = combatAction(book, defeat, { kind: 'defend' }, 'max');
    expect(
      [escape, returnChalice, defeat].map((state) => {
        expect(state.scene.ending).toBe(true);
        return book.endings?.find((ending) => ending.passage === state.scene.passageId)?.title;
      }),
    ).toEqual(['Vaultbreaker', 'The Chalice Stays', 'Taken by the Tide']);
  });

  describe('The Light at Gull Point', () => {
    const book = result.books.find((entry) => entry.slug === 'gull-point-light')!;
    const move = (state: GameState, target: string) => {
      const choice = state.scene.choices.find((entry) => entry.target === target);
      if (!choice || choice.locked)
        throw new Error(`No open choice to '${target}' in '${state.scene.passageId}'`);
      return choose(book, state, choice.id);
    };
    const path = (state: GameState, ...targets: string[]) => targets.reduce(move, state);
    const title = (state: GameState) => {
      expect(state.scene.ending).toBe(true);
      return book.endings?.find((ending) => ending.passage === state.scene.passageId)?.title;
    };

    it('earns Dagny testimony through standing without spending a favor', () => {
      const start = newGame(book, 1, 'constable');
      expect(journalView(book, start).npcs).toEqual([]);
      const docks = move(start, 'docks');
      expect(docks.standing?.dagny).toBe(-1);
      expect(docks.scene.choices.find((choice) => choice.target === 'dagny_talks')?.locked).toBe(
        true,
      );
      const helped = path(docks, 'brannoc', 'docks_return');
      expect(helped.standing?.dagny).toBe(3);
      expect(journalView(book, helped).discoveries.map((note) => note.id)).toContain('dagny_trust');
      const testimony = move(helped, 'dagny_talks');
      expect(testimony.inventory.dagny_statement).toBe(1);
      expect(testimony.stats.favors).toBe(helped.stats.favors);
      expect(checkSave(book, JSON.parse(JSON.stringify(testimony)))).toEqual({
        ok: true,
        state: testimony,
      });
      const refused = rollCheck(book, docks, 0, 'min');
      expect(refused.standing?.dagny).toBe(-2);
      expect(journalView(book, docks).npcs[0].label).toBe('wary');
    });

    it('solves the case with clues and favors, tracking leads in the journal', () => {
      const start = newGame(book, 1, 'regular');
      const lamp = path(start, 'lighthouse', 'tamsin', 'lamp_room');
      const found = rollCheck(book, lamp, 0, 'max');
      const atQuay = path(found, 'lighthouse_exit', 'quay');
      expect(journalView(book, atQuay).leads).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: 'check_lamp', resolved: true }),
          expect.objectContaining({ id: 'who_paid', resolved: false }),
        ]),
      );
      const solved = path(
        atQuay,
        'chandlery',
        'ledger_favor',
        'ledger_read',
        'quay',
        'docks',
        'dagny_favor',
        'dagny_talks',
        'quay',
        'magistrate',
        'accuse_vell',
        'justice',
      );
      expect(solved.stats).toMatchObject({ hours: 2, favors: 1 });
      expect(title(solved)).toBe('The Lantern Relit');
      const view = journalView(book, solved);
      expect(view.discoveries.map((note) => note.id)).toEqual([
        'dagny_trust',
        'tamsin_sober',
        'watered_oil',
        'ledger_page',
        'dagny_statement',
      ]);
      expect(view.leads.filter((lead) => !lead.resolved).map((lead) => lead.id)).toEqual([
        'vell_motive',
      ]);
      expect(view.path.at(-1)?.text).toBe('Lay out the oil, the ledger and the rest');
      expect(checkSave(book, JSON.parse(JSON.stringify(solved)))).toEqual({
        ok: true,
        state: solved,
      });
    });

    it('forces the verdict when time runs out and names the wrong suspect', () => {
      let state = newGame(book, 1);
      state = path(state, 'lighthouse', 'quay', 'lighthouse', 'quay', 'docks', 'brannoc', 'quay');
      expect(state.stats).toMatchObject({ hours: 1, favors: 2 });
      state = path(state, 'chandlery', 'quay');
      expect(state.scene.choices.map((choice) => choice.target)).toEqual(['magistrate']);
      const magistrate = move(state, 'magistrate');
      expect(magistrate.scene.choices.some((choice) => choice.target === 'quay')).toBe(false);
      const hanged = path(magistrate, 'accuse_tamsin', 'wrong_name');
      expect(title(hanged)).toBe('The Wrong Name');
      expect(hanged.scene.markdown).toContain('Tamsin Hale it is');
    });

    it('uses gear and origins, and offers a bribe and an unproven accusation', () => {
      const clerk = newGame(book, 1, 'clerk');
      const lamp = path(clerk, 'lighthouse', 'lamp_room');
      expect(lamp.scene.choices.find((choice) => choice.target === 'lamp_found')?.locked).toBe(
        true,
      );
      expect(move(setEquipment(book, lamp, 'loupe'), 'lamp_found').inventory.watered_oil).toBe(1);
      const offer = path(
        clerk,
        'chandlery',
        'ledger_clerk',
        'ledger_read',
        'quay',
        'counting_house',
      );
      expect(move(offer, 'policy_found').inventory.policy_copy).toBe(1);
      const bargain = path(offer, 'bribe_offer', 'bargain');
      expect(title(bargain)).toBe('A Quiet Bargain');
      expect(journalView(book, bargain).decisions.map((note) => note.id)).toEqual(['took_bribe']);

      const constable = newGame(book, 1, 'constable');
      expect(
        path(constable, 'chandlery', 'ledger_warrant', 'ledger_read').inventory.ledger_page,
      ).toBe(1);
      expect(title(path(constable, 'magistrate', 'accuse_vell', 'unproven'))).toBe('Case Unproven');
    });
  });
});

describe('The Gull Point Affair campaign', () => {
  const result = compileBooks(booksDir, publicDir);
  const compiled = compileCampaigns(
    fileURLToPath(new URL('../../../../campaigns', import.meta.url)),
    result.books,
    publicDir,
  );
  const campaign = compiled.campaigns.find((entry) => entry.slug === 'gull-point')!;
  const { books } = result;
  const light = books.find((entry) => entry.slug === 'gull-point-light')!;
  const inquest = books.find((entry) => entry.slug === 'gull-point-inquest')!;
  const move = (state: GameState, target: string) => {
    const book = state.bookSlug === light.slug ? light : inquest;
    const choice = state.scene.choices.find((entry) => entry.target === target);
    if (!choice || choice.locked)
      throw new Error(`No open choice to '${target}' in '${state.scene.passageId}'`);
    return choose(book, state, choice.id);
  };
  const path = (state: GameState, ...targets: string[]) => targets.reduce(move, state);
  const playLight = (origin: string, play: (state: GameState) => GameState): CampaignSave => {
    const started = startAdventure(
      campaign,
      books,
      newCampaign(campaign, books, origin),
      'light',
      1,
    );
    return commitAdventure(campaign, books, updateAdventure(started, play(started.current!.game)));
  };
  const outcomes = {
    justice: playLight('regular', (start) => {
      const lamp = rollCheck(light, path(start, 'lighthouse', 'tamsin', 'lamp_room'), 0, 'max');
      return path(
        lamp,
        'lighthouse_exit',
        'quay',
        'chandlery',
        'ledger_favor',
        'ledger_read',
        'quay',
        'docks',
        'dagny_favor',
        'dagny_talks',
        'quay',
        'magistrate',
        'accuse_vell',
        'justice',
      );
    }),
    unproven: playLight('constable', (start) =>
      path(start, 'magistrate', 'accuse_vell', 'unproven'),
    ),
    tamsin: playLight('regular', (start) =>
      path(start, 'magistrate', 'accuse_tamsin', 'wrong_name'),
    ),
    dagny: playLight('clerk', (start) => path(start, 'magistrate', 'accuse_dagny', 'wrong_name')),
    bargain: playLight('clerk', (start) =>
      path(
        start,
        'chandlery',
        'ledger_clerk',
        'ledger_read',
        'quay',
        'counting_house',
        'bribe_offer',
        'bargain',
      ),
    ),
  };
  const enter = (save: CampaignSave, seed = 1) =>
    startAdventure(campaign, books, save, 'inquest', seed).current!.game;

  it('compiles without errors or warnings', () => {
    expect(compiled.errors).toEqual([]);
    expect(compiled.warnings).toEqual([]);
    expect(inquest.campaignOnly).toBe(true);
  });

  it('shows the consequences of each Gull Point outcome on the hub', () => {
    expect(campaignConsequences(campaign, newCampaign(campaign, books, 'clerk'))).toEqual([]);
    expect(campaignConsequences(campaign, outcomes.justice)).toEqual([
      "Vell's fraud is on the record.",
      'Dagny Rusk will speak for you.',
    ]);
    expect(campaignConsequences(campaign, outcomes.unproven)).toEqual([
      'Your case against Vell fell apart. He walked free.',
    ]);
    expect(campaignConsequences(campaign, outcomes.tamsin)).toEqual([
      "Tamsin Hale paid for Vell's crime on your word.",
    ]);
    expect(campaignConsequences(campaign, outcomes.bargain)).toEqual([
      "Vell's silver is in your pocket.",
    ]);
  });

  it('exports each Gull Point outcome and closes the inquest after the bribe', () => {
    expect(outcomes.justice.state).toEqual({
      vell_status: 'exposed',
      wrongly_accused: '',
      dagny_trust: 3,
    });
    expect(outcomes.unproven.state.vell_status).toBe('unproven');
    expect(outcomes.tamsin.state).toMatchObject({
      vell_status: 'wrongly_named',
      wrongly_accused: 'Tamsin Hale',
    });
    expect(outcomes.dagny.state.wrongly_accused).toBe('Dagny Rusk');
    expect(outcomes.bargain.state.vell_status).toBe('bribed');
    expect(outcomes.bargain.adventures.inquest.status).toBe('closed');
    expect(outcomes.justice.adventures.inquest.status).toBe('available');
    expect(() => enter(outcomes.bargain)).toThrow('not available');
  });

  it('carries evidence, favors and trust into the inquest', () => {
    const exposed = enter(outcomes.justice);
    expect(exposed.player).toEqual({ name: 'Ilse Marrow', origin: 'regular' });
    expect(exposed.scene.markdown).toContain('in the dock in irons');
    expect(exposed.inventory).toMatchObject({ watered_oil: 1, ledger_page: 1, dagny_statement: 1 });
    expect(exposed.stats.favors).toBe(outcomes.justice.character.stats.favors);
    const floor = move(exposed, 'floor');
    expect(floor.scene.choices.find((choice) => choice.target === 'dagny_stand')?.locked).toBe(
      false,
    );

    const accusedDagny = move(enter(outcomes.dagny), 'floor');
    expect(accusedDagny.standing?.dagny).toBe(-3);
    expect(accusedDagny.scene.choices.map((choice) => choice.target)).not.toContain('dagny_stand');
    expect(accusedDagny.inventory.loupe).toBe(1);

    const constable = move(enter(outcomes.unproven), 'floor');
    expect(constable.scene.choices.find((choice) => choice.target === 'subpoena')?.locked).toBe(
      false,
    );
  });

  it('covers every inquest ending and choice from campaign starts', () => {
    const starts = Object.entries(outcomes)
      .filter(([name]) => name !== 'bargain')
      .flatMap(([, save]) => [enter(save, 1), enter(save, 42)]);
    const report = checkCoverage(inquest, { starts });
    expect(report.softLocks).toEqual([]);
    expect(report.uncoveredEndings).toEqual([]);
    expect(report.uncoveredChoices).toEqual([]);
  }, 30000);
});

describe('The Orrery Job campaign', () => {
  const result = compileBooks(booksDir, publicDir);
  const compiled = compileCampaigns(
    fileURLToPath(new URL('../../../../campaigns', import.meta.url)),
    result.books,
    publicDir,
  );
  const campaign = compiled.campaigns.find((entry) => entry.slug === 'orrery-job')!;
  const { books } = result;
  const bookOf = (state: GameState) => books.find((entry) => entry.slug === state.bookSlug)!;
  const gala = books.find((entry) => entry.slug === 'orrery-gala')!;
  const leadIds = ['plans', 'sergeant', 'market'];
  const move = (state: GameState, target: string) => {
    const choice = state.scene.choices.find((entry) => entry.target === target);
    if (!choice || choice.locked)
      throw new Error(`No open choice to '${target}' in '${state.scene.passageId}'`);
    return choose(bookOf(state), state, choice.id);
  };
  const path = (state: GameState, ...targets: string[]) => targets.reduce(move, state);
  const check = (state: GameState, force: 'min' | 'max') =>
    rollCheck(bookOf(state), state, 0, force);
  // Scripted routes to every named ending of every lead. Some need a particular origin or purse,
  // so a script throws when its route is locked for the current character.
  const roll = (index: number, force: 'min' | 'max') => (state: GameState) =>
    rollCheck(bookOf(state), state, index, force);
  const buy = (item: string) => (state: GameState) => trade(bookOf(state), state, 'buy', item);
  const routes: Record<string, Record<string, (state: GameState) => GameState>> = {
    plans: {
      copied: roll(0, 'max'),
      grabbed: roll(1, 'max'),
      driven_off: roll(0, 'min'),
    },
    sergeant: {
      turned: roll(0, 'max'),
      paid: (state) => move(buy('marker')(state), 'turned'),
      squeezed: roll(1, 'max'),
      rebuffed: roll(1, 'min'),
    },
    market: {
      invited: (state) => move(buy('invitation')(state), 'invited'),
      cutter: roll(1, 'max'),
      fleeced: roll(0, 'min'),
    },
  };
  const play = (save: CampaignSave, id: string, route: string): CampaignSave => {
    const started = startAdventure(campaign, books, save, id, 1);
    const game = routes[id][route](started.current!.game);
    return commitAdventure(campaign, books, updateAdventure(started, game));
  };
  const available = (save: CampaignSave) =>
    Object.keys(save.adventures).filter((id) => save.adventures[id].status === 'available');
  const enter = (save: CampaignSave, seed = 1) =>
    startAdventure(campaign, books, save, 'gala', seed).current!.game;

  // Every reachable combination of lead outcomes: one lead, or a lead followed by the lead it
  // leaves open. Each combination is played with the first origin whose purse and stats allow it.
  const combos = new Map<string, CampaignSave>();
  const tryPlay = (save: CampaignSave, id: string, route: string) => {
    try {
      return play(save, id, route);
    } catch {
      return undefined;
    }
  };
  for (const origin of campaign.origins)
    for (const first of leadIds)
      for (const firstRoute of Object.keys(routes[first])) {
        const one = tryPlay(newCampaign(campaign, books, origin), first, firstRoute);
        if (!one) continue;
        if (!combos.has(`${first}:${firstRoute}`)) combos.set(`${first}:${firstRoute}`, one);
        const second = available(one).find((id) => id !== 'gala')!;
        for (const secondRoute of Object.keys(routes[second])) {
          const key = `${first}:${firstRoute} ${second}:${secondRoute}`;
          if (combos.has(key)) continue;
          const two = tryPlay(one, second, secondRoute);
          if (two) combos.set(key, two);
        }
      }

  it('compiles without errors or warnings, with every book campaign-only', () => {
    expect(compiled.errors).toEqual([]);
    expect(compiled.warnings).toEqual([]);
    expect(campaign.start).toEqual(leadIds);
    for (const adventure of campaign.adventures)
      expect(books.find((book) => book.slug === adventure.book)?.campaignOnly).toBe(true);
  });

  it('covers every lead ending and choice from a fresh start', () => {
    for (const slug of ['orrery-plans', 'orrery-sergeant', 'orrery-market']) {
      const report = checkCoverage(books.find((book) => book.slug === slug)!);
      expect(report.softLocks, slug).toEqual([]);
      expect(report.uncoveredEndings, slug).toEqual([]);
      expect(report.uncoveredChoices, slug).toEqual([]);
    }
  }, 30000);

  it('closes one lead with each other lead, so only two can be followed', () => {
    const fresh = newCampaign(campaign, books, 'cutpurse');
    expect(available(fresh).sort()).toEqual([...leadIds].sort());
    expect(fresh.adventures.gala.status).toBe('locked');
    const closes = { plans: 'sergeant', sergeant: 'market', market: 'plans' };
    for (const [first, closed] of Object.entries(closes)) {
      const save = play(fresh, first, Object.keys(routes[first]).at(-1)!);
      expect(save.adventures[closed].status, first).toBe('closed');
      expect(available(save).sort(), first).toEqual(
        ['gala', leadIds.find((id) => id !== first && id !== closed)!].sort(),
      );
    }
    for (const [key, save] of combos) {
      const closed = leadIds.filter((id) => save.adventures[id].status === 'closed');
      expect(closed, key).toHaveLength(1);
      expect(available(save).length, key).toBe(key.includes(' ') ? 1 : 2);
      expect(available(save), key).toContain('gala');
    }
  });

  it('reaches every combination of lead outcomes the cycle allows', () => {
    // 10 single-lead outcomes, then plans -> market, sergeant -> plans and market -> sergeant.
    // Nobody has 5 crowns left for Venn's marker after buying the invitation or being robbed.
    const unaffordable = ['market:invited sergeant:paid', 'market:fleeced sergeant:paid'];
    expect(unaffordable.filter((key) => combos.has(key))).toEqual([]);
    expect(combos.size).toBe(10 + 3 * 3 + 4 * 3 + 3 * 4 - unaffordable.length);
  });

  it('turns earlier outcomes into routes, alarms and standing at the gala', () => {
    const grabbed = enter(combos.get('plans:grabbed')!);
    expect(grabbed.stats.alarm).toBe(1);
    expect(grabbed.inventory.floorplan).toBe(1);
    expect(grabbed.flags.plans_ending).toBe('grabbed');
    expect(grabbed.scene.choices.map((choice) => choice.target)).toContain('roof');

    const copied = enter(combos.get('plans:copied')!);
    expect(copied.stats.alarm).toBe(0);

    const turned = path(enter(combos.get('sergeant:turned')!), 'servants');
    expect(turned.standing?.venn).toBe(5);
    expect(turned.scene.choices.map((choice) => choice.target)).toEqual(['hall']);

    const squeezed = path(enter(combos.get('sergeant:squeezed')!), 'servants');
    expect(squeezed.standing?.venn).toBe(-2);
    expect(squeezed.scene.choices.map((choice) => choice.target)).toEqual(['betrayed', 'gates']);
    expect(gala.endings?.find((ending) => ending.passage === 'betrayed')?.title).toBe(
      "The Sergeant's Whistle",
    );

    const invited = enter(combos.get('market:invited')!);
    expect(invited.scene.choices.map((choice) => choice.target)).toEqual(['ballroom']);
    const cutter = path(enter(combos.get('plans:copied market:cutter')!), 'roof', 'hall');
    const ghost = path(move(cutter, 'prize'), 'ghost');
    expect(ghost.scene.ending).toBe(true);
    expect(ghost.inventory.orrery_heart).toBe(1);
  });

  it.each([
    {
      lead: 'sergeant:squeezed',
      closedByGala: 'plans',
      finish: (game: GameState) => path(game, 'servants', 'betrayed'),
      ending: 'betrayed',
      closedText: "The architect's plans are locked in the Spire vault, out of reach.",
    },
    {
      lead: 'market:invited',
      closedByGala: 'sergeant',
      finish: (game: GameState) => check(game, 'min'),
      ending: 'caught',
      closedText: 'Venn is no longer available for a private word.',
    },
    {
      lead: 'plans:copied',
      closedByGala: 'market',
      finish: (game: GameState) => check(path(game, 'roof', 'hall', 'smashed', 'prize'), 'max'),
      ending: 'escape',
      closedText: 'Mother Sallow has gone to ground. Her stall at the Lantern Market stands empty.',
    },
  ])(
    'closes $closedByGala after the $lead gala route without crediting an unplayed lead',
    ({ lead, closedByGala, finish, ending, closedText }) => {
      const one = combos.get(lead)!;
      expect(one.adventures[closedByGala].status).toBe('available');
      const started = startAdventure(campaign, books, one, 'gala', 1);
      const result = finish(started.current!.game);
      expect(result.scene.passageId).toBe(ending);
      const done = commitAdventure(campaign, books, updateAdventure(started, result));
      expect(done.adventures[closedByGala].status).toBe('closed');
      expect(
        campaign.adventures.find((adventure) => adventure.id === closedByGala)?.closedText,
      ).toBe(closedText);
      expect(campaignFinished(done)).toBe(true);
    },
  );

  it('covers every gala ending and choice from every combination of lead outcomes', () => {
    const starts = [...combos.values()].map((save) => enter(save));
    const report = checkCoverage(gala, { starts, maxStates: 20000 });
    expect(report.softLocks).toEqual([]);
    expect(report.uncoveredEndings).toEqual([]);
    expect(report.uncoveredChoices).toEqual([]);
  }, 60000);
});

describe("The Tidewardens' Chalice campaign", () => {
  const result = compileBooks(booksDir, publicDir);
  const compiled = compileCampaigns(
    fileURLToPath(new URL('../../../../campaigns', import.meta.url)),
    result.books,
    publicDir,
  );
  const campaign = compiled.campaigns.find((entry) => entry.slug === 'tidewardens')!;
  const { books } = result;
  const vault = books.find((entry) => entry.slug === 'sunken-vault')!;
  const bell = books.find((entry) => entry.slug === 'sunken-vault-bell')!;
  const bookOf = (state: GameState) => (state.bookSlug === vault.slug ? vault : bell);
  const move = (state: GameState, target: string) => {
    const choice = state.scene.choices.find((entry) => entry.target === target);
    if (!choice || choice.locked)
      throw new Error(`No open choice to '${target}' in '${state.scene.passageId}'`);
    return choose(bookOf(state), state, choice.id);
  };
  const path = (state: GameState, ...targets: string[]) => targets.reduce(move, state);
  const roll = (state: GameState, force: 'min' | 'max', index = 0) =>
    rollCheck(bookOf(state), state, index, force);
  const fight = (state: GameState, kind: 'attack' | 'defend' = 'attack') => {
    let next = state;
    for (let round = 0; round < 30 && next.combat; round++)
      next = combatAction(bookOf(next), next, { kind }, 'max');
    return next;
  };
  const targets = (state: GameState) => state.scene.choices.map((choice) => choice.target);
  const locked = (state: GameState, target: string) =>
    state.scene.choices.find((choice) => choice.target === target)?.locked;
  const title = (state: GameState) =>
    bookOf(state).endings?.find((ending) => ending.passage === state.scene.passageId)?.title;
  const playVault = (origin: string, play: (state: GameState) => GameState): CampaignSave => {
    const started = startAdventure(
      campaign,
      books,
      newCampaign(campaign, books, origin),
      'vault',
      1,
    );
    return commitAdventure(campaign, books, updateAdventure(started, play(started.current!.game)));
  };
  // The smuggler's route to the vault plinth: down the chute, over the rubble and through the lock.
  const smugglerToTreasure = (start: GameState) => {
    const rubble = roll(path(start, 'smuggler_chute', 'landing', 'rubble'), 'max');
    return fight(roll(move(rubble, 'vault_door'), 'max'));
  };
  const delverToVault = (start: GameState) =>
    path(start, 'delver_climb', 'rubble_ok', 'vault_door', 'forced', 'vault');
  const outcomes = {
    // Scholar: charter past the guard, swims for the sigil and walks out with the chalice.
    charter: playVault('scholar', (start) => {
      const swim = roll(
        path(start, 'guard', 'charter_passage', 'stairs', 'landing', 'flooded'),
        'max',
      );
      return path(fight(path(swim, 'vault_door', 'vault')), 'ascent', 'escape');
    }),
    // Smuggler: slips the chalice past the guard without paying.
    sneak: playVault('smuggler', (start) => roll(move(smugglerToTreasure(start), 'ascent'), 'max')),
    // Smuggler: leaves the chalice on the plinth, with a full purse.
    plinth: playVault('smuggler', (start) => move(smugglerToTreasure(start), 'return_chalice')),
    // Scholar: leaves the chalice on the plinth with only five gold.
    scholarPlinth: playVault('scholar', (start) => {
      const swim = roll(
        path(start, 'guard', 'charter_passage', 'stairs', 'landing', 'flooded'),
        'max',
      );
      return move(fight(path(swim, 'vault_door', 'vault')), 'return_chalice');
    }),
    // Delver: sneaks down, is caught on the way out and hands the chalice to the guard.
    surrendered: playVault('delver', (start) => {
      const landing = roll(move(start, 'stairs'), 'max');
      const ascent = move(fight(delverToVault(landing)), 'ascent');
      return path(roll(ascent, 'min'), 'return_chalice');
    }),
    // Delver: pays the toll and leaves the chalice behind.
    paid: playVault('delver', (start) =>
      move(
        fight(delverToVault(path(start, 'guard', 'bribe', 'stairs', 'landing'))),
        'return_chalice',
      ),
    ),
    death: playVault('smuggler', (start) => {
      const rubble = roll(path(start, 'smuggler_chute', 'landing', 'rubble'), 'max');
      return fight(roll(move(rubble, 'vault_door'), 'max'), 'defend');
    }),
  };
  const enter = (save: CampaignSave, seed = 1) =>
    startAdventure(campaign, books, save, 'bell', seed).current!.game;

  it('compiles without errors or warnings and keeps The Sunken Vault in the library', () => {
    expect(compiled.errors).toEqual([]);
    expect(compiled.warnings).toEqual([]);
    expect(bell.campaignOnly).toBe(true);
    expect(vault.campaignOnly).toBeFalsy();
    expect(campaign.origins).toEqual(['smuggler', 'scholar', 'delver']);
    expect(campaign.character.leveling).toBe(true);
  });

  it('exports how the vault ended and closes the sequel after a death', () => {
    expect(outcomes.charter.state).toEqual({
      chalice_fate: 'taken',
      maren_trust: 3,
    });
    expect(outcomes.sneak.state).toEqual({
      chalice_fate: 'taken',
      maren_trust: -2,
    });
    expect(outcomes.plinth.state).toEqual({
      chalice_fate: 'returned',
      maren_trust: 0,
    });
    expect(outcomes.surrendered.state).toEqual({
      chalice_fate: 'surrendered',
      maren_trust: 1,
    });
    expect(outcomes.paid.state).toEqual({
      chalice_fate: 'returned',
      maren_trust: 1,
    });
    expect(outcomes.death.adventures.vault.ending).toBe('death');
    expect(outcomes.death.state.chalice_fate).toBe('unknown');
    expect(outcomes.death.adventures.bell.status).toBe('closed');
    expect(outcomes.charter.adventures.bell.status).toBe('available');
    expect(() => enter(outcomes.death)).toThrow('not available');
    expect(campaignFinished(outcomes.death)).toBe(true);
  });

  it('shows the consequences of each vault outcome on the hub', () => {
    expect(campaignConsequences(campaign, newCampaign(campaign, books, 'delver'))).toEqual([]);
    expect(campaignConsequences(campaign, outcomes.charter)).toEqual([
      'The Chalice of the Tide is in your pack. It hums like the sea.',
      "The chapel guard saw the Tidewardens' seal in your hands.",
    ]);
    expect(campaignConsequences(campaign, outcomes.sneak)).toEqual([
      'The Chalice of the Tide is in your pack. It hums like the sea.',
      'The chapel guard knows you slipped past her with the chalice.',
    ]);
    expect(campaignConsequences(campaign, outcomes.plinth)).toEqual([
      'You left the chalice on its plinth and the vault standing open.',
    ]);
    expect(campaignConsequences(campaign, outcomes.surrendered)).toEqual([
      'The chapel guard took the chalice from your hands.',
    ]);
  });

  it('carries the chalice, sigil, gold, level and the guard into the sequel', () => {
    const charter = enter(outcomes.charter);
    expect(charter.player).toEqual({ name: 'Wren', origin: 'scholar' });
    expect(charter.inventory).toMatchObject({
      chalice: 1,
      sigil: 1,
      charter: 1,
    });
    expect(charter.level).toBe(outcomes.charter.character.level);
    expect(charter.level).toBeGreaterThan(1);
    expect(charter.standing?.maren).toBe(3);
    expect(targets(charter)).toEqual(['collector', 'maren', 'chapel']);
    expect(locked(charter, 'chapel')).toBe(false);
    expect(targets(move(charter, 'chapel'))).toContain('sea_gate');
    const cave = path(charter, 'chapel', 'sea_gate', 'bell_cave');
    expect(targets(cave)).toEqual(['warden_fight', 'charter_oath', 'warden_words']);

    // Without the chalice the chapel stays shut until it is recovered.
    const plinth = enter(outcomes.plinth);
    expect(plinth.inventory.chalice).toBe(0);
    expect(plinth.inventory.gold).toBe(9);
    expect(locked(plinth, 'chapel')).toBe(true);
    expect(plinth.scene.markdown).toContain('took the chalice from the plinth');
    const nessa = move(plinth, 'nessa');
    expect(locked(nessa, 'nessa_buy')).toBe(false);
    expect(targets(nessa)).toContain('nessa_sneak');
    expect(targets(nessa)).not.toContain('nessa_maren');
    const bought = path(nessa, 'nessa_buy', 'harbor');
    expect(bought.inventory).toMatchObject({ chalice: 1, gold: 3 });
    expect(locked(bought, 'chapel')).toBe(false);
    expect(targets(bought)).not.toContain('nessa');

    const poor = move(enter(outcomes.scholarPlinth), 'nessa');
    expect(poor.inventory.gold).toBe(5);
    expect(locked(poor, 'nessa_buy')).toBe(true);
    expect(targets(poor)).not.toContain('nessa_sneak');
    expect(move(poor, 'nessa_maren').inventory.chalice).toBe(1);

    const sneak = move(enter(outcomes.sneak), 'maren');
    expect(sneak.standing?.maren).toBe(-2);
    expect(sneak.scene.markdown).toContain('Thief');
  });

  it('makes the surrendered chalice depend on earning the guard’s trust', () => {
    const start = enter(outcomes.surrendered);
    expect(start.inventory.chalice).toBe(0);
    expect(targets(start)).not.toContain('nessa');
    const maren = move(start, 'maren');
    expect(maren.standing?.maren).toBe(1);
    expect(locked(maren, 'maren_gives')).toBe(true);
    const helped = move(roll(move(maren, 'sandbags'), 'max'), 'maren');
    expect(helped.standing?.maren).toBe(2);
    expect(targets(helped)).not.toContain('sandbags');
    expect(move(helped, 'maren_gives').inventory.chalice).toBe(1);
  });

  it.each([
    {
      ending: 'sold',
      title: 'Sold to the Collector',
      from: 'sneak' as const,
      finish: (game: GameState) => path(game, 'collector', 'sold'),
      consequence: 'Magister Orlo sailed away with the chalice. Saltmere is underwater.',
    },
    {
      ending: 'bell_rung',
      title: 'The Tide Bell',
      from: 'charter' as const,
      finish: (game: GameState) =>
        path(game, 'chapel', 'sea_gate', 'bell_cave', 'charter_oath', 'bell', 'bell_rung'),
      consequence: 'The Tide Bell rang once, and the sea went out.',
    },
    {
      ending: 'warden',
      title: 'The Last Tidewarden',
      from: 'surrendered' as const,
      finish: (game: GameState) => {
        const helped = path(roll(path(game, 'maren', 'sandbags'), 'max'), 'maren', 'maren_gives');
        const cave = path(helped, 'harbor', 'chapel', 'bell_shaft', 'bell_cave', 'warden_fight');
        return path(fight(cave), 'warden');
      },
      consequence: 'Saltmere has a Tidewarden again.',
    },
    {
      ending: 'drowned',
      title: 'Claimed by the Deep',
      from: 'plinth' as const,
      finish: (game: GameState) => fight(path(game, 'nessa', 'nessa_fight'), 'defend'),
      consequence: 'You never came back up. Beneath the chapel, the bell tolls on.',
    },
  ])(
    'reaches $title and records it on the hub',
    ({ ending, title: name, from, finish, consequence }) => {
      const started = startAdventure(campaign, books, outcomes[from], 'bell', 1);
      const game = finish(started.current!.game);
      expect(game.scene.passageId).toBe(ending);
      expect(game.scene.ending).toBe(true);
      expect(title(game)).toBe(name);
      const done = commitAdventure(campaign, books, updateAdventure(started, game));
      expect(done.adventures.bell).toMatchObject({ status: 'completed', ending });
      expect(campaignFinished(done)).toBe(true);
      const lines = campaignConsequences(campaign, done);
      expect(lines).toContain(consequence);
      expect(lines).not.toContain('The Chalice of the Tide is in your pack. It hums like the sea.');
    },
  );

  it('covers every sequel ending and choice from campaign starts', () => {
    const starts = Object.entries(outcomes)
      .filter(([name]) => name !== 'death')
      .flatMap(([, save]) => [enter(save, 1), enter(save, 42)]);
    const report = checkCoverage(bell, { starts });
    expect(report.softLocks).toEqual([]);
    expect(report.uncoveredEndings).toEqual([]);
    expect(report.uncoveredChoices).toEqual([]);
  }, 60000);
});
