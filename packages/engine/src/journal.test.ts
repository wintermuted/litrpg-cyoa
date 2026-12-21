import { describe, expect, it } from 'vitest';
import { checkSave, choose, combatAction, newGame, rollCheck, MAX_JOURNAL } from './engine';
import { journalView } from './journal';
import { storyMap } from './storyMap';
import {
  combatBook,
  COMBAT_MD,
  COMBAT_YAML,
  compileFixture,
  TEST_MD,
  TEST_YAML,
  testBook,
} from './testFixtures';
import type { GameState } from './types';

const JOURNAL_YAML = `${TEST_YAML}
endings:
  win: Victory
journal:
  decisions:
    opened: You forced the door open.
  discoveries:
    key: { text: A brass key was waiting at the start. }
  leads:
    door: { text: Find out what the key opens., if: has(key), until: visited(door) }
`;

const journalBook = () => {
  const out = compileFixture(JOURNAL_YAML);
  if (!out.book) throw new Error(out.errors.join('\n'));
  return out.book;
};
const pick = (book: ReturnType<typeof testBook>, s: GameState, text: string) =>
  choose(book, s, s.scene.choices.find((c) => c.text === text)!.id);

describe('run journal', () => {
  it('records choices, checks and combat outcomes without changing the source state', () => {
    const book = testBook();
    const start = newGame(book, 3);
    expect(start.journal).toEqual([]);
    const door = pick(book, start, 'Open the door');
    expect(start.journal).toEqual([]);
    expect(door.journal).toEqual([
      { turn: start.turn, passage: 'start', kind: 'choice', text: 'Open the door' },
    ]);
    const back = pick(book, door, 'Back');
    const rolled = rollCheck(book, back, 0, 'max');
    expect(rolled.journal.map((entry) => entry.text ?? entry.message)).toEqual([
      'Open the door',
      'Back',
      { key: 'journal.checkSucceeded', params: { label: 'Leap the gap' } },
    ]);
    expect(rollCheck(book, back, 1).journal.at(-1)).toEqual({
      turn: back.turn,
      passage: 'start',
      kind: 'check',
      message: { key: 'journal.checkFailed', params: { label: 'Impossible' } },
    });
    const unlabeled = compileFixture(TEST_YAML, TEST_MD.replace(' | Impossible}', '}')).book!;
    const plain = newGame(unlabeled, 3);
    expect(plain.scene.checks[1]).not.toHaveProperty('label');
    const rolledPlain = rollCheck(unlabeled, plain, plain.scene.checks[1].id);
    expect(rolledPlain.scene.lastRoll).not.toHaveProperty('label');
    expect(rolledPlain.journal.at(-1)?.message).toEqual({
      key: 'journal.checkFailed',
      params: { label: { key: 'check.roll', params: { source: '1d6 > 6' } } },
    });

    const fight = combatBook();
    let won = newGame(fight, 1);
    while (won.combat) won = combatAction(fight, won, { kind: 'attack' }, 'max');
    expect(won.journal).toEqual([
      {
        turn: expect.any(Number),
        passage: 'fight',
        kind: 'combat',
        message: { key: 'journal.defeatedEnemy', params: { name: 'Goblin' } },
      },
    ]);
  });

  it('survives save/load, accepts legacy saves and rejects damaged journals', () => {
    const book = testBook();
    const door = pick(book, newGame(book, 3), 'Open the door');
    expect(checkSave(book, JSON.parse(JSON.stringify(door)))).toEqual({ ok: true, state: door });
    const legacy = { ...door, journal: undefined };
    expect(checkSave(book, legacy)).toMatchObject({ ok: true, state: { journal: [] } });
    const rolled = rollCheck(book, pick(book, door, 'Back'), 0, 'max');
    expect(checkSave(book, JSON.parse(JSON.stringify(rolled)))).toEqual({
      ok: true,
      state: rolled,
    });
    const englishJournal = [
      { turn: 0, passage: 'start', kind: 'check', text: 'Leap the gap: succeeded' },
      { turn: 1, passage: 'fight', kind: 'combat', text: 'Defeated Goblin' },
    ];
    expect(checkSave(book, { ...door, journal: englishJournal })).toMatchObject({
      ok: true,
      state: { journal: englishJournal },
    });
    const message = { key: 'journal.defeatedEnemy', params: { name: 'Goblin' } };
    for (const journal of [
      'nope',
      [{ turn: -1, passage: 'start', kind: 'choice', text: 'x' }],
      [{ turn: 1, passage: 'start', kind: 'teleport', text: 'x' }],
      [null],
      Array.from({ length: MAX_JOURNAL + 1 }, () => door.journal[0]),
      [{ turn: 1, passage: 'start', kind: 'combat' }],
      [{ turn: 1, passage: 'start', kind: 'combat', text: 'x', message }],
      [{ turn: 1, passage: 'start', kind: 'combat', message: { key: 'log.playerDefeated' } }],
      [{ turn: 1, passage: 'start', kind: 'combat', message: { ...message, params: [1] } }],
    ]) {
      expect(checkSave(book, { ...door, journal })).toEqual({
        ok: false,
        reason: { key: 'save.journal' },
      });
    }
  });

  it('caps the path log', () => {
    const book = testBook();
    let s = newGame(book, 3);
    for (let i = 0; i < MAX_JOURNAL / 2 + 5; i++)
      s = pick(book, pick(book, s, 'Open the door'), 'Back');
    expect(s.journal).toHaveLength(MAX_JOURNAL);
    expect(s.journal.at(-1)?.text).toBe('Back');
  });

  it('derives decisions, discoveries and leads from the current state', () => {
    const book = journalBook();
    const start = newGame(book, 3);
    expect(journalView(book, start)).toEqual({
      npcs: [],
      path: [],
      decisions: [],
      discoveries: [{ id: 'key', text: 'A brass key was waiting at the start.' }],
      leads: [{ id: 'door', text: 'Find out what the key opens.', resolved: false }],
    });
    const door = pick(book, start, 'Open the door');
    expect(journalView(book, door)).toMatchObject({
      decisions: [{ id: 'opened', text: 'You forced the door open.' }],
      leads: [{ id: 'door', resolved: true }],
    });
    // Undo is just the previous state: its journal is unchanged.
    expect(journalView(book, start).decisions).toEqual([]);
  });

  it('validates journal settings', () => {
    const errors = (journal: string) =>
      compileFixture(`${TEST_YAML}\njournal:\n${journal}`).errors.join('\n');
    expect(errors('  clues: {}')).toContain("Unknown journal section 'clues'");
    expect(errors('  discoveries:\n    nothing: Unknown name.')).toContain(
      "Unknown name 'nothing'",
    );
    expect(errors('  leads:\n    x: { text: Roll, if: 1d6 > 3 }')).toContain(
      'Dice rolls are not allowed',
    );
    expect(errors('  decisions:\n    opened: { text: Done, until: opened }')).toContain(
      'only leads',
    );
    expect(errors('  leads:\n    x: { if: opened }')).toContain('needs a valid id, text');
    expect(errors('  leads:\n    x: { text: Go, until: visited(nowhere) }')).toContain(
      "Unknown passage 'nowhere'",
    );
  });
});

describe('story map', () => {
  it('lists every passage with depths, outcomes and endings', () => {
    const book = journalBook();
    const map = storyMap(book);
    expect(map.nodes.map((n) => n.id).sort()).toEqual(Object.keys(book.passages).sort());
    const node = (id: string) => map.nodes.find((n) => n.id === id)!;
    expect(node('start')).toMatchObject({
      depth: 0,
      start: true,
      terminal: false,
      file: 'story.md',
    });
    expect(node('door').depth).toBe(1);
    expect(node('win')).toMatchObject({ terminal: true, endingTitle: 'Victory' });
    expect(node('dead')).toMatchObject({ triggerTarget: true, depth: 2 });
    expect(map.edges).toContainEqual({
      from: 'start',
      to: 'secret',
      kind: 'choice',
      label: 'Secret path',
      conditional: true,
    });
    expect(map.edges).toContainEqual(
      expect.objectContaining({
        from: 'start',
        to: 'lose',
        kind: 'failure',
        label: 'Leap the gap: failure',
      }),
    );
    expect(map.edges).toContainEqual(
      expect.objectContaining({ from: 'door', to: 'start', kind: 'choice', conditional: false }),
    );

    const fight = storyMap(combatBook());
    expect(fight.edges.filter((e) => e.from === 'fight').map((e) => e.kind)).toEqual(
      expect.arrayContaining(['victory', 'defeat', 'flee', 'choice', 'success', 'failure']),
    );
  });

  it('maps learning links and group combat outcomes in the same story', () => {
    const book = combatBook(
      COMBAT_YAML,
      COMBAT_MD.replace('goblin ->', 'goblin + goblin ->').replace(
        'Escaped.',
        '{math: 1 + 1 -> win | objects: shells | hint: Add one more. | reveal: Two shells.}',
      ),
    );
    const map = storyMap(book);
    expect(map.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'victory', label: 'Defeat goblin and goblin' }),
        expect.objectContaining({ from: 'escape', to: 'win', kind: 'learning' }),
      ]),
    );
    expect(map.nodes.find((node) => node.id === 'escape')?.terminal).toBe(false);
  });

  it('marks edges inside conditional branches', () => {
    const md = TEST_MD.replace('## door\n', '## door\n{if: opened}\n[[Win -> win]]\n{/if}\n');
    const out = compileFixture(TEST_YAML, md);
    if (!out.book) throw new Error(out.errors.join('\n'));
    expect(storyMap(out.book).edges).toContainEqual(
      expect.objectContaining({ from: 'door', to: 'win', conditional: true }),
    );
  });
});
