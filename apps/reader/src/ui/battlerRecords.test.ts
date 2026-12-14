import { describe, expect, it } from 'vitest';
import {
  BATTLER_RECORDS_KEY,
  emptyBattlerRecords,
  loadBattlerRecords,
  parseBattlerRecords,
  practiceRecordKey,
  recordGauntlet,
  recordPractice,
  saveBattlerRecords,
} from './battlerRecords';

describe('Battler records', () => {
  it('counts outcomes independently and only improves win records on victory', () => {
    const key = practiceRecordKey('book', 'wolf', undefined, 'fighter');
    let records = emptyBattlerRecords();
    records = recordPractice(records, key, 'fled', 1, 10, 100);
    expect(records.practice[key]).toMatchObject({ fastestWin: null, bestHealth: null });
    records = recordPractice(records, key, 'victory', 4, 8, 200);
    records = recordPractice(records, key, 'victory', 2, 4, 300);
    records = recordPractice(records, key, 'defeat', 1, 0, 400);
    expect(records.practice[key]).toEqual({
      fights: 4,
      wins: 2,
      losses: 1,
      escapes: 1,
      fastestWin: 2,
      bestHealth: 8,
      lastFought: 400,
    });
    expect(records.practice[practiceRecordKey('book', 'wolf', undefined)]).toBeUndefined();
    expect(practiceRecordKey('book', 'wolf', 1)).not.toBe(practiceRecordKey('book', 'wolf', 2));
    expect(practiceRecordKey('stock', 'wolf', undefined)).not.toBe(
      practiceRecordKey('stock', 'wolf', 1),
    );
  });

  it('ranks Gauntlet runs by wins, then rounds, and keeps the seed on ties', () => {
    const first = recordGauntlet(emptyBattlerRecords(), { seed: 1, wins: 0, rounds: 2 });
    const clear = recordGauntlet(first.records, { seed: 2, wins: 5, rounds: 12 });
    const faster = recordGauntlet(clear.records, { seed: 3, wins: 5, rounds: 9 });
    const tie = recordGauntlet(faster.records, { seed: 4, wins: 5, rounds: 9 });
    expect(first.newBest && clear.newBest && faster.newBest).toBe(true);
    expect(tie.newBest).toBe(false);
    expect(tie.records.gauntlet).toEqual({
      runs: 4,
      completed: 3,
      best: { seed: 3, wins: 5, rounds: 9 },
    });
  });

  it.each([
    null,
    '{',
    '{"practice":[],"gauntlet":{}}',
    '{"practice":{"wolf":{"fights":1}},"gauntlet":{"runs":0,"completed":0,"best":null}}',
    '{"practice":{},"gauntlet":{"runs":1,"completed":1,"best":{"seed":1,"wins":1,"rounds":2}}}',
  ])('starts fresh for invalid or missing data (%s)', (raw) => {
    expect(parseBattlerRecords(raw)).toEqual(emptyBattlerRecords());
  });

  it('round-trips the current key without touching old versions or story saves', () => {
    const values = new Map([
      ['litrpg-cyoa-battler-records:v0', '{}'],
      ['litrpg-cyoa:book:auto', 'story save'],
    ]);
    const storage = () => ({
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    });
    expect(loadBattlerRecords(storage)).toEqual(emptyBattlerRecords());
    const records = recordGauntlet(
      recordPractice(
        emptyBattlerRecords(),
        practiceRecordKey('book', 'wolf', 1),
        'victory',
        2,
        4,
        100,
      ),
      { seed: 42, wins: 2, rounds: 10 },
    ).records;
    expect(saveBattlerRecords(records, storage)).toBe(true);
    expect(loadBattlerRecords(storage)).toEqual(records);
    expect(values.has(BATTLER_RECORDS_KEY)).toBe(true);
    expect(values.get('litrpg-cyoa:book:auto')).toBe('story save');
    expect(values.get('litrpg-cyoa-battler-records:v0')).toBe('{}');
  });

  it('handles unavailable storage', () => {
    const unavailable = () => {
      throw new Error('Storage disabled');
    };
    expect(loadBattlerRecords(unavailable)).toEqual(emptyBattlerRecords());
    expect(saveBattlerRecords(emptyBattlerRecords(), unavailable)).toBe(false);
  });
});
