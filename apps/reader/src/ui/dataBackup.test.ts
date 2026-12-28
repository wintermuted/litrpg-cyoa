// @vitest-environment jsdom

import type { GameState } from '@litrpg-cyoa/engine';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AUDIO_SETTINGS_KEY, writeAudioSettings } from '../audio/audioSettings';
import { languageStorageKey } from '../i18n/config';
import { BATTLER_RECORDS_KEY } from './battlerRecords';
import {
  BACKUP_APP,
  BACKUP_SCHEMA_VERSION,
  backupFileName,
  checkBackup,
  createBackup,
  restoreBackup,
  summarizeBackup,
} from './dataBackup';
import { DAILY_DELVE_STORAGE_KEY, DELVE_STORAGE_KEY } from './delveStorage';
import { KIDS_SKILL_LEVEL_KEY, writeKidsSkillLevel } from './kidsSettings';
import { SETTINGS_KEY, writeReadingSettings } from './readingSettings';
import { AUTOSAVE, AUTOSAVE_BACKUP, SLOTS, recordEnding, writeSave } from './storage';

/** Another app's key on the same origin, which a backup must leave alone. */
const OTHER_APP_KEY = 'pixel-art-builder:artworks';

/** Returns everything in `localStorage`, by key. */
function stored(): Record<string, string> {
  return Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)!;
      return [key, localStorage.getItem(key)!];
    }),
  );
}

/** Saves some of every kind of data the reader keeps, the way the reader saves it. */
function saveEverything() {
  const state = { turn: 3, scene: { passageId: 'start' } } as unknown as GameState;
  for (const slot of [AUTOSAVE, AUTOSAVE_BACKUP, ...SLOTS]) writeSave('sunken-vault', slot, state);
  writeSave('little-trail', AUTOSAVE, state, [state]);
  recordEnding('sunken-vault', 'escape', []);
  localStorage.setItem('litrpg-cyoa:campaign:tidewardens:auto', '{"save":{"format":1}}');
  localStorage.setItem('litrpg-cyoa:campaign:tidewardens:backup', 'damaged {');
  localStorage.setItem(DELVE_STORAGE_KEY, '{"run":null,"records":{"best":2}}');
  localStorage.setItem(DAILY_DELVE_STORAGE_KEY, '{"run":null,"records":{}}');
  localStorage.setItem(BATTLER_RECORDS_KEY, '{"practice":{}}');
  writeAudioSettings({ enabled: false, music: 0.2, effects: 0.4 });
  writeReadingSettings({
    textSize: 'large',
    lineSpacing: 'wide',
    theme: 'sepia',
    motion: 'reduced',
  });
  writeKidsSkillLevel('level-2');
  localStorage.setItem(languageStorageKey, 'en-XA');
  localStorage.setItem(OTHER_APP_KEY, '["other app"]');
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('backing up and restoring all reading progress', () => {
  it('restores the same data after storage is cleared', () => {
    saveEverything();
    const before = stored();
    const now = new Date('2026-12-28T10:00:00Z');
    const backup = createBackup(now)!;
    expect(backup).toMatchObject({
      app: BACKUP_APP,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: '2026-12-28T10:00:00.000Z',
    });
    for (const key of [
      'litrpg-cyoa:sunken-vault:auto',
      'litrpg-cyoa:sunken-vault:auto-backup',
      'litrpg-cyoa:sunken-vault:1',
      'litrpg-cyoa:sunken-vault:2',
      'litrpg-cyoa:sunken-vault:3',
      'litrpg-cyoa:sunken-vault:endings',
      'litrpg-cyoa:little-trail:auto',
      'litrpg-cyoa:campaign:tidewardens:auto',
      'litrpg-cyoa:campaign:tidewardens:backup',
      DELVE_STORAGE_KEY,
      DAILY_DELVE_STORAGE_KEY,
      BATTLER_RECORDS_KEY,
      AUDIO_SETTINGS_KEY,
      SETTINGS_KEY,
      KIDS_SKILL_LEVEL_KEY,
      languageStorageKey,
    ]) {
      expect(backup.data[key]).toBe(before[key]);
    }
    expect(Object.keys(backup.data)).toHaveLength(Object.keys(before).length - 1);
    expect(backup.data).not.toHaveProperty(OTHER_APP_KEY);

    const file = JSON.stringify(backup, null, 2);
    localStorage.clear();
    const check = checkBackup(file);
    if (!check.ok) throw new Error(check.problem.reason);
    expect(restoreBackup(check.backup)).toBe(true);
    const { [OTHER_APP_KEY]: _other, ...expected } = before;
    expect(stored()).toEqual(expected);
  });

  it('replaces the reader’s data, removing what the backup lacks, and leaves other apps alone', () => {
    localStorage.setItem('litrpg-cyoa:sunken-vault:1', 'newer save');
    localStorage.setItem('litrpg-cyoa:little-trail:auto', 'only here');
    localStorage.setItem(OTHER_APP_KEY, 'kept');
    const restored = restoreBackup({
      app: BACKUP_APP,
      schemaVersion: 1,
      exportedAt: '2026-12-01T00:00:00Z',
      data: { 'litrpg-cyoa:sunken-vault:1': 'older save' },
    });
    expect(restored).toBe(true);
    expect(stored()).toEqual({
      'litrpg-cyoa:sunken-vault:1': 'older save',
      [OTHER_APP_KEY]: 'kept',
    });
  });

  it('puts the old data back when storage refuses the backup', () => {
    saveEverything();
    const before = stored();
    const setItem = Storage.prototype.setItem;
    let writes = 0;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (
      this: Storage,
      key: string,
      value: string,
    ) {
      if (++writes === 2) throw new DOMException('Full', 'QuotaExceededError');
      setItem.call(this, key, value);
    });
    const restored = restoreBackup({
      app: BACKUP_APP,
      schemaVersion: 1,
      exportedAt: '2026-12-01T00:00:00Z',
      data: { 'litrpg-cyoa:a:1': 'one', 'litrpg-cyoa:b:1': 'two', 'litrpg-cyoa:c:1': 'three' },
    });
    expect(restored).toBe(false);
    expect(stored()).toEqual(before);
  });

  it('reports storage that is turned off instead of making an empty backup', () => {
    vi.spyOn(Storage.prototype, 'key').mockImplementation(() => {
      throw new DOMException('Denied', 'SecurityError');
    });
    localStorage.setItem('litrpg-cyoa:sunken-vault:1', 'save');
    expect(createBackup()).toBeUndefined();
  });

  it('names the file after the day on the reader’s own calendar', () => {
    expect(backupFileName(new Date(2026, 0, 5, 23, 30))).toBe('litrpg-cyoa-backup-2026-01-05.json');
  });

  it('counts each book and campaign once and notes records and settings', () => {
    saveEverything();
    expect(summarizeBackup(createBackup()!.data)).toEqual({
      books: 2,
      campaigns: 1,
      delve: true,
      battler: true,
      settings: true,
    });
    expect(summarizeBackup({ 'litrpg-cyoa:checks:1': '{}' })).toEqual({
      books: 1,
      campaigns: 0,
      delve: false,
      battler: false,
      settings: false,
    });
  });
});

describe('checking a backup file', () => {
  const valid = { app: BACKUP_APP, schemaVersion: 1, exportedAt: '2026-12-28T10:00:00.000Z' };

  it.each([
    ['text that isn’t JSON', 'not json'],
    ['a list', '[]'],
    ['no app', JSON.stringify({ ...valid, app: undefined, data: {} })],
    ['no format version', JSON.stringify({ ...valid, schemaVersion: undefined, data: {} })],
    ['a format version in text', JSON.stringify({ ...valid, schemaVersion: '1', data: {} })],
    ['a fractional format version', JSON.stringify({ ...valid, schemaVersion: 1.5, data: {} })],
    ['format version 0', JSON.stringify({ ...valid, schemaVersion: 0, data: {} })],
    ['no date', JSON.stringify({ ...valid, exportedAt: undefined, data: {} })],
    ['a date that isn’t one', JSON.stringify({ ...valid, exportedAt: 'yesterday', data: {} })],
    ['no data', JSON.stringify(valid)],
    ['data in a list', JSON.stringify({ ...valid, data: [] })],
    ['another app’s key', JSON.stringify({ ...valid, data: { themeMode: 'dark' } })],
    ['a value that isn’t text', JSON.stringify({ ...valid, data: { 'litrpg-cyoa:x:1': {} } })],
  ])('refuses %s as damaged', (_name, text) => {
    expect(checkBackup(text)).toEqual({ ok: false, problem: { reason: 'malformed' } });
  });

  it('refuses another app’s backup and a newer format, naming why', () => {
    expect(checkBackup(JSON.stringify({ ...valid, app: 'sub-killer', data: {} }))).toEqual({
      ok: false,
      problem: { reason: 'otherApp', app: 'sub-killer' },
    });
    expect(
      checkBackup(JSON.stringify({ ...valid, schemaVersion: 2, data: { future: [1] } })),
    ).toEqual({ ok: false, problem: { reason: 'newerSchema', schemaVersion: 2 } });
  });

  it('accepts a backup with nothing in it', () => {
    expect(checkBackup(JSON.stringify({ ...valid, data: {} }))).toEqual({
      ok: true,
      backup: { ...valid, data: {} },
    });
  });
});
