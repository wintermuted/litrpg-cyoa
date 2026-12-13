import { describe, expect, it } from 'vitest';
import { compileFixture } from './testFixtures';
import { checkSave, choose, newGame, rollCheck, setEquipment } from './engine';
import { evaluate, parseExpr } from './expr';
import { knownNpcs, npcStanding } from './standing';
import { journalView } from './journal';
import { checkCoverage } from './coverage';

const yaml = `
title: Standing
start: start
stats: { wit: 0 }
items:
  lens: { name: Lens, equip: { wit: 1 } }
inventory: { lens: 1 }
npcs:
  captain:
    name: Captain
    thresholds: { trusted: 3, wary: -1, friendly: 1 }
  friend: { name: Old friend, standing: 3 }
journal:
  discoveries:
    trusted: { text: The captain trusts you., if: npc.captain >= 3 }
endings: { win: Welcome, lose: Refused }
`;
const md = `
## start
[[Help -> help | if: !visited(help)]]
[[Demand -> demand]]
[[Enter -> win | req: npc.captain >= 3]]
## help
{set: npc.captain = npc.captain + 3}
Standing: {{npc.captain}}.
{if: npc.captain >= 3}A warm welcome.{/if}
[[Back -> start]]
{check: npc.captain + 1d6 >= 4 -> win | lose | Persuade}
## demand
{set: npc.captain = npc.captain - 2}
[[Back -> start]]
## win
Welcome.
## lose
Refused.
`;
function fixture(settings = yaml, passages = md) {
  const result = compileFixture(settings, passages);
  if (!result.book) throw new Error(result.errors.join('\n'));
  return result.book;
}

describe('NPC standing', () => {
  const book = fixture();

  it('starts known relationships, hides unmet NPCs and does not reveal them through expressions', () => {
    const state = newGame(book, 1);
    expect(knownNpcs(book, state)).toEqual([
      { id: 'friend', name: 'Old friend', standing: 3, label: 'friendly' },
    ]);
    expect(npcStanding(book, state, 'captain')).toBe(0);
    expect(evaluate(parseExpr('npc.captain'), { book, state })).toBe(0);
    expect(state.standing).toEqual({ friend: 3 });
    expect(() => npcStanding(book, state, 'absent')).toThrow("Unknown NPC 'absent'");
    expect(state.scene.choices.find((choice) => choice.text === 'Enter')?.locked).toBe(true);
  });

  it('does not read inherited object properties as standing for valid NPC ids', () => {
    const inherited = fixture(
      'title: Inherited\nstart: start\nnpcs:\n  toString: { name: Witness }',
      '## start\nBefore: {{npc.toString}}.\n{set: npc.toString = npc.toString + 1}\nAfter: {{npc.toString}}.',
    );
    const state = newGame(inherited, 1);
    expect(state.scene.markdown).toContain('Before: 0.');
    expect(state.scene.markdown).toContain('After: 1.');
    expect(checkSave(inherited, JSON.parse(JSON.stringify(state)))).toEqual({ ok: true, state });
  });

  it('applies signed effects immutably, labels unsorted thresholds and gates checks, text and choices', () => {
    const start = newGame(book, 1);
    const helped = choose(book, start, 0);
    expect(helped.standing).toEqual({ friend: 3, captain: 3 });
    expect(helped.scene.markdown).toContain('Standing: 3.');
    expect(helped.scene.markdown).toContain('A warm welcome.');
    expect(journalView(book, helped).discoveries).toEqual([
      { id: 'trusted', text: 'The captain trusts you.' },
    ]);
    expect(journalView(book, helped).npcs[0]).toMatchObject({ label: 'trusted' });
    const returned = choose(book, helped, 0);
    expect(returned.scene.choices.find((choice) => choice.text === 'Enter')?.locked).toBe(false);
    expect(rollCheck(book, helped, 0, 'min').scene.passageId).toBe('win');
    const insulted = choose(book, start, 1);
    expect(knownNpcs(book, insulted)[0]).toMatchObject({ standing: -2, label: 'wary' });
    expect(knownNpcs(book, { standing: { captain: 1 } })[0].label).toBe('friendly');
    expect(start.standing).toEqual({ friend: 3 });
    expect(journalView(book, start).discoveries).toEqual([]);
  });

  it('preserves passage-time standing for gate refreshes and save/load without replaying effects', () => {
    const gates = fixture(
      yaml,
      md.replace(
        '[[Back -> start]]\n{check:',
        '[[Early -> win | req: npc.captain >= 3]]\n{set: npc.captain = -2}\n[[Back -> start]]\n{check:',
      ),
    );
    const helped = choose(gates, newGame(gates, 1), 0);
    expect(helped.standing?.captain).toBe(-2);
    expect(helped.scene.choices[0].locked).toBe(false);
    const loaded = checkSave(gates, JSON.parse(JSON.stringify(helped)));
    if (!loaded.ok) throw new Error(loaded.reason);
    expect(loaded.state).toEqual(helped);
    const equipped = setEquipment(gates, loaded.state, 'lens');
    expect(equipped.scene.choices[0].locked).toBe(false);
    expect(equipped.standing?.captain).toBe(-2);
    expect(equipped.rng).toBe(helped.rng);
  });

  it('migrates older saves and changed NPC catalogs while preserving surviving values', () => {
    const state = choose(book, newGame(book, 1), 0);
    const old = structuredClone(state);
    delete old.standing;
    for (const context of Object.values(old.sceneContexts)) delete context.standing;
    expect(checkSave(book, old)).toMatchObject({
      ok: true,
      state: { standing: { friend: 3 } },
    });
    const updated = fixture(
      yaml.replace(
        '  friend: { name: Old friend, standing: 3 }',
        '  newcomer: { name: New friend, standing: -1 }',
      ),
    );
    expect(checkSave(updated, state)).toMatchObject({
      ok: true,
      state: { standing: { captain: 3, newcomer: -1 } },
      warning: expect.stringContaining('book was updated'),
    });
  });

  it('rejects malformed, unsafe and unknown standing in saves and gate snapshots', () => {
    const state = newGame(book, 1);
    for (const standing of [
      null,
      [],
      4,
      { captain: true },
      { captain: 1.5 },
      { captain: Infinity },
      { captain: Number.MAX_SAFE_INTEGER + 1 },
      { absent: 2 },
      JSON.parse('{"__proto__":1}'),
    ]) {
      expect(checkSave(book, { ...state, standing }).ok).toBe(false);
      const sceneContexts = Object.fromEntries(
        Object.entries(state.sceneContexts).map(([key, context]) => [
          key,
          { ...context, standing },
        ]),
      );
      expect(checkSave(book, { ...state, sceneContexts }).ok).toBe(false);
    }
  });

  it('rejects non-numeric and overflowing effect results instead of coercing or corrupting state', () => {
    for (const value of ['true', '"3"', '9007199254740991 + 1']) {
      const invalid = fixture(yaml, md.replace('npc.captain + 3', value));
      const state = newGame(invalid, 1);
      expect(() => choose(invalid, state, 0)).toThrow('standing must be a safe whole number');
      expect(state.standing).toEqual({ friend: 3 });
    }
  });

  it('validates NPC declarations, references and assignments', () => {
    for (const declaration of [
      '  captain: null',
      '  captain: { name: "" }',
      '  bad-id: { name: Bad }',
      '  __proto__: { name: Bad }',
      '  captain: { name: Captain, standing: 0.1 }',
      '  captain: { name: Captain, thresholds: [] }',
      '  captain: { name: Captain, thresholds: {} }',
      '  captain: { name: Captain, thresholds: { friendly: 1, trusted: 1 } }',
      '  captain: { name: Captain, thresholds: { friendly: true } }',
    ]) {
      expect(
        compileFixture(`title: Bad\nstart: start\nnpcs:\n${declaration}`, '## start\nDone.').errors
          .length,
      ).toBeGreaterThan(0);
    }
    expect(
      compileFixture(yaml, md.replace('npc.captain + 3', 'npc.missing + 3')).errors.join('\n'),
    ).toContain("Unknown NPC 'missing'");
    expect(
      compileFixture(yaml, md.replace('{set: npc.captain', '{set: npc.missing')).errors.join('\n'),
    ).toContain("Unknown NPC 'missing'");
    expect(
      compileFixture(
        'title: Bad\nstart: start\nflags: { npc: false }',
        '## start\nDone.',
      ).errors.join('\n'),
    ).toContain("'npc' is a reserved word");
  });

  it('samples standing-gated routes and outcomes with normal engine moves', () => {
    const report = checkCoverage(book, { maxStates: 300, maxDepth: 8, seeds: [1] });
    expect(report.reachedEndings).toEqual(['lose', 'win']);
    expect(report.uncoveredChoices).toEqual([]);
    expect(report.softLocks).toEqual([]);
  });
});
