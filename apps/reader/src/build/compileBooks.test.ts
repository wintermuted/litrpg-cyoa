import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  campaignConsequences,
  checkSave,
  checkCoverage,
  choose,
  combatAction,
  commitAdventure,
  journalView,
  newCampaign,
  newGame,
  rollCheck,
  setEquipment,
  startAdventure,
  trade,
  updateAdventure,
  type CampaignSave,
  type GameState,
} from '@litrpg-cyoa/engine';
import { compileBooks, compileCampaigns } from './compileBooks';

describe('bundled books', () => {
  const result = compileBooks(fileURLToPath(new URL('../../../../books', import.meta.url)));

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
      const report = checkCoverage(book);
      expect(report.softLocks, book.slug).toEqual([]);
      expect(report.uncoveredEndings, book.slug).toEqual([]);
      expect(report.uncoveredChoices, book.slug).toEqual([]);
    }
  }, 30000);

  it('can be started and played', () => {
    const book = result.books.find((b) => b.slug === 'sunken-vault')!;
    const s = newGame(book, 1);
    expect(s.scene.markdown).toContain('Wren');
    const pews = choose(book, s, s.scene.choices.find((c) => c.target === 'pews')!.id);
    expect(pews.inventory.lockpick).toBe(1);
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
  const result = compileBooks(fileURLToPath(new URL('../../../../books', import.meta.url)));
  const compiled = compileCampaigns(
    fileURLToPath(new URL('../../../../campaigns', import.meta.url)),
    result.books,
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
