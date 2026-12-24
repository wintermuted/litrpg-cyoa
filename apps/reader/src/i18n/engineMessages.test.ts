import { afterEach, expect, it, vi } from 'vitest';
import {
  EngineError,
  evaluate,
  parseExpr,
  type CombatLogLine,
  type EngineMessage,
} from '@litrpg-cyoa/engine';
import i18n from './config';
import en from './locales/en';
import {
  combatLogText,
  engineMessageText,
  errorText,
  type CatalogHasEngineKeys,
} from './engineMessages';
import { ENEMY_DEFINITION_PROBLEMS } from '../../../../packages/engine/src/testFixtures';

const t = i18n.t;

afterEach(() => vi.restoreAllMocks());

it('has an English catalog entry for every engine message key', () => {
  const keysExist: CatalogHasEngineKeys = true;
  expect(keysExist).toBe(true);
});

it('renders combat log lines with their round and target prefixes', () => {
  const lines: CombatLogLine[] = [
    { key: 'log.blocks', params: { names: ['Goblin', 'Goblin'], count: 2 } },
    { key: 'log.blocks', params: { names: ['Giant rat'], count: 1 } },
    {
      round: 2,
      target: 1,
      targetName: 'Goblin 2',
      key: 'log.playerCriticalAffinity',
      params: { hit: 23, defense: 2, damage: 23, element: 'fire', affinity: 'weak' },
    },
    {
      round: 3,
      key: 'log.itemBuffed',
      params: { item: 'Battle tonic', status: 'strengthened', count: 1 },
    },
    { round: 3, key: 'log.regen', params: { status: 'regen', amount: 3 } },
    { round: 4, key: 'log.itemCured', params: { item: 'Antidote', statuses: ['poison', 'bleed'] } },
  ];
  expect(lines.map((line) => combatLogText(t, line))).toEqual([
    'Goblin, Goblin block your path.',
    'Giant rat blocks your path.',
    'Round 2: Target 2 (Goblin 2): Attack 23 vs 2: critical hit, dealt 23 fire damage (super effective).',
    'Round 3: Status: Battle tonic granted the Strengthened buff (1 round remaining).',
    'Round 3: Status: Regeneration restored 3 health.',
    'Round 4: Used Antidote: cured Poison, Bleed.',
  ]);
});

it('shows log lines from older saves as they were written', () => {
  expect(combatLogText(t, 'Round 1: Attack 4 vs 13: missed.')).toBe(
    'Round 1: Attack 4 vs 13: missed.',
  );
});

it('numbers repeated enemies with the catalog pattern, so a language can reorder it', () => {
  const name: EngineMessage = { key: 'enemy.numbered', params: { name: 'Goblin', number: 2 } };
  const line: CombatLogLine = {
    round: 1,
    target: 1,
    targetName: name,
    key: 'log.enemyDefeated',
    params: { name },
  };
  expect(combatLogText(t, line)).toBe('Round 1: Target 2 (Goblin 2): Defeated Goblin 2.');

  const reordered = i18n.createInstance();
  void reordered.init({
    lng: 'en',
    initAsync: false,
    interpolation: { escapeValue: false },
    resources: {
      en: {
        translation: {
          ...en,
          engine: { ...en.engine, enemy: { numbered: 'No. {{number}} {{name}}' } },
        },
      },
    },
  });
  expect(combatLogText(reordered.t, line)).toBe(
    'Round 1: Target 2 (No. 2 Goblin): Defeated No. 2 Goblin.',
  );
});

it('renders plural and nested messages', () => {
  expect(engineMessageText(t, { key: 'skill.cooldown', params: { count: 1 } })).toBe(
    'Ready in 1 round',
  );
  expect(engineMessageText(t, { key: 'skill.cooldown', params: { count: 3 } })).toBe(
    'Ready in 3 rounds',
  );
  const reason: EngineMessage = { key: 'save.differentBook', params: { book: 'other' } };
  expect(
    engineMessageText(t, { key: 'campaignSave.adventureNotRestoredReason', params: { reason } }),
  ).toBe(
    "The adventure in progress couldn't be restored: This save belongs to a different book ('other'). Your campaign progress is unchanged.",
  );
});

it('shows engine errors as their message and anything else as a general message', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const unknown = new EngineError(
    { key: 'errors.unknownEnemy', params: { enemy: 'imp' } },
    "Unknown enemy 'imp'",
  );
  expect(errorText(t, unknown)).toBe("Unknown enemy 'imp'");
  expect(error).not.toHaveBeenCalled();
  const bug = new TypeError('x is undefined');
  expect(errorText(t, bug)).toBe('Something went wrong. Try again, or reload the page.');
  expect(error).toHaveBeenCalledWith(bug);
});

it('formats numbers in engine messages for the reader’s language', () => {
  expect(engineMessageText(t, { key: 'log.gainedXp', params: { xp: 1234 } })).toBe(
    'Gained 1,234 XP.',
  );
  expect(
    combatLogText(t, {
      round: 1200,
      key: 'log.itemBuffed',
      params: { item: 'Battle tonic', status: 'strengthened', count: 1500 },
    }),
  ).toMatch(/^Round 1,200: .*1,500 rounds remaining/);
});

it('shows every expression error from the catalog, with the expression and column', () => {
  const sources = ['3d1', '"open', 'hp = 3', 'dex # 2', '(dex', 'launch(x)', 'dex >=', ')', ' '];
  const state = { stats: {}, flags: {}, inventory: {}, visited: {}, player: { name: 'Wren' } };
  const thunks = [
    ...sources.map((source) => () => parseExpr(source)),
    () => evaluate(parseExpr('1d6'), { book: { items: [] }, state }),
    () => evaluate(parseExpr('player.age'), { book: { items: [] }, state }),
    () => evaluate({ kind: 'call', name: 'launch', args: [] }, { book: { items: [] }, state }),
    () =>
      evaluate(
        {
          kind: 'binary',
          op: '^' as never,
          left: { kind: 'num', value: 1 },
          right: { kind: 'num', value: 2 },
        },
        { book: { items: [] }, state },
      ),
  ];
  const pseudo = i18n.getFixedT('en-XA');
  for (const thunk of thunks) {
    let error: unknown;
    try {
      thunk();
    } catch (cause) {
      error = cause;
    }
    expect(error).toBeInstanceOf(EngineError);
    // The English catalog text matches the English message the engine keeps for logs.
    expect(errorText(t, error)).toBe((error as Error).message);
    expect(errorText(pseudo, error)).not.toBe((error as Error).message);
  }
});

it('shows every enemy definition problem from the catalog, with the YAML as written', () => {
  const pseudo = i18n.getFixedT('en-XA');
  for (const { problem } of ENEMY_DEFINITION_PROBLEMS) {
    // The English catalog text matches the English message the compiler still prints.
    expect(engineMessageText(t, problem)).toBe(problem.message);
    expect(engineMessageText(pseudo, problem)).not.toBe(problem.message);
  }
  const keys = (catalog: object, prefix: string): string[] =>
    Object.entries(catalog).flatMap(([key, value]) =>
      typeof value === 'string' ? [`${prefix}.${key}`] : keys(value as object, `${prefix}.${key}`),
    );
  expect(new Set(ENEMY_DEFINITION_PROBLEMS.map(({ problem }) => problem.key))).toEqual(
    new Set(keys(en.engine.compile, 'compile')),
  );
});
