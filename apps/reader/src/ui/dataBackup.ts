import { AUDIO_SETTINGS_KEY } from '../audio/audioSettings';
import { languageStorageKey } from '../i18n/config';
import { BATTLER_RECORDS_KEY } from './battlerRecords';
import { DAILY_DELVE_STORAGE_KEY, DELVE_STORAGE_KEY } from './delveStorage';
import { KIDS_SKILL_LEVEL_KEY } from './kidsSettings';
import { SETTINGS_KEY } from './readingSettings';

/** The app a backup is from: the repository's name, as every wintermuted app's backup names it. */
export const BACKUP_APP = 'litrpg-cyoa';

/** The version of the backup format this release writes, and the newest one it can restore. */
export const BACKUP_SCHEMA_VERSION = 1;

/**
 * What a backup holds: the text stored under each `localStorage` key that starts with
 * `litrpg-cyoa`, exactly as stored. Damaged values are kept too, since the reader already copes
 * with them and the campaign backup slot exists to keep them.
 */
export type BackupData = Record<string, string>;

/**
 * A backup file's contents, in the format every wintermuted app uses, so a page or script that
 * knows nothing about the reader's data can still tell which app and version a backup is from.
 */
export interface Backup {
  /** The app the backup is from, `litrpg-cyoa`. */
  app: typeof BACKUP_APP;
  /** The version of the format of `data`. */
  schemaVersion: number;
  /** When the backup was made, as an ISO 8601 timestamp in UTC. */
  exportedAt: string;
  /** The reader's saved progress, records and settings. */
  data: BackupData;
}

/**
 * Why a file can't be restored: it isn't a backup or is damaged, it's from another app, or it's
 * from a newer version of the format than this release can read.
 */
export type BackupProblem =
  | { reason: 'malformed' }
  | { reason: 'otherApp'; app: string }
  | { reason: 'newerSchema'; schemaVersion: number };

/** The result of reading a file as a backup: the backup, or why it can't be restored. */
export type BackupCheck = { ok: true; backup: Backup } | { ok: false; problem: BackupProblem };

/** What a backup holds, for the reader to see before restoring it. */
export interface BackupSummary {
  /** How many books have saves or endings in it. */
  books: number;
  /** How many campaigns have progress in it. */
  campaigns: number;
  /** Whether it has Delve or Daily Delve runs or records. */
  delve: boolean;
  /** Whether it has Battler records. */
  battler: boolean;
  /** Whether it has reading, sound, language or Kids' Adventures settings. */
  settings: boolean;
}

/** The keys of the settings the reader saves, which a backup holds beside the progress. */
const SETTING_KEYS = new Set([
  SETTINGS_KEY,
  AUDIO_SETTINGS_KEY,
  languageStorageKey,
  KIDS_SKILL_LEVEL_KEY,
]);

/** Returns the part of a key before its version, such as `litrpg-cyoa-delve:`. */
const family = (key: string) => key.slice(0, key.indexOf(':') + 1);

/** Returns whether a `localStorage` key holds the reader's data, so a backup includes it. */
export function isBackupKey(key: string): boolean {
  return key.startsWith(BACKUP_APP);
}

/** Returns whether a value is a plain object, not `null` or an array. */
function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns the reader's data from `localStorage`, sorted by key.
 *
 * @throws `DOMException` if storage is turned off.
 */
function readData(): BackupData {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (key !== null && isBackupKey(key)) keys.push(key);
  }
  const data: BackupData = {};
  for (const key of keys.sort()) {
    const value = localStorage.getItem(key);
    if (value !== null) data[key] = value;
  }
  return data;
}

/**
 * Returns a backup of everything the reader keeps in this browser: every book's saves, autosave
 * and endings, campaign progress, Delve and Battler records, and the settings.
 *
 * @param now - When the backup is made. Defaults to now.
 * @returns The backup, or `undefined` when browser storage is unavailable.
 */
export function createBackup(now = new Date()): Backup | undefined {
  try {
    return {
      app: BACKUP_APP,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      data: readData(),
    };
  } catch {
    return undefined;
  }
}

/**
 * Returns the file name for a backup made at a time, dated on the reader's own calendar, such as
 * `litrpg-cyoa-backup-2026-12-28.json`.
 */
export function backupFileName(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return `${BACKUP_APP}-backup-${date}.json`;
}

/**
 * Backs up everything the reader keeps in this browser, as {@link createBackup} does, and downloads
 * it as a file named by {@link backupFileName}.
 *
 * @param now - When the backup is made. Defaults to now.
 * @returns The downloaded file's name, or `undefined` when browser storage is unavailable.
 */
export function downloadBackup(now = new Date()): string | undefined {
  const backup = createBackup(now);
  if (!backup) return undefined;
  const file = backupFileName(now);
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file;
  link.click();
  URL.revokeObjectURL(url);
  return file;
}

/**
 * Reads a file's text as a backup and checks that this release can restore it: it's JSON in the
 * shared backup format, from this app, in a format version no newer than this release's, and
 * holds only the reader's keys, each with text.
 */
export function checkBackup(text: string): BackupCheck {
  const malformed: BackupCheck = { ok: false, problem: { reason: 'malformed' } };
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    return malformed;
  }
  if (!isObject(file) || typeof file.app !== 'string' || !file.app) return malformed;
  if (file.app !== BACKUP_APP) return { ok: false, problem: { reason: 'otherApp', app: file.app } };
  const { schemaVersion, exportedAt, data } = file;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isSafeInteger(schemaVersion) ||
    schemaVersion < 1
  )
    return malformed;
  if (schemaVersion > BACKUP_SCHEMA_VERSION)
    return { ok: false, problem: { reason: 'newerSchema', schemaVersion } };
  if (typeof exportedAt !== 'string' || Number.isNaN(Date.parse(exportedAt))) return malformed;
  if (
    !isObject(data) ||
    !Object.entries(data).every(([key, value]) => isBackupKey(key) && typeof value === 'string')
  )
    return malformed;
  return {
    ok: true,
    backup: { app: BACKUP_APP, schemaVersion, exportedAt, data: data as BackupData },
  };
}

/** Returns what a backup holds, counting each book and campaign once however many keys it has. */
export function summarizeBackup(data: BackupData): BackupSummary {
  const books = new Set<string>();
  const campaigns = new Set<string>();
  const summary = { delve: false, battler: false, settings: false };
  for (const key of Object.keys(data)) {
    const campaign = /^litrpg-cyoa:campaign:([^:]+):/.exec(key);
    const book = /^litrpg-cyoa:([^:]+):[^:]+$/.exec(key);
    if (SETTING_KEYS.has(key)) summary.settings = true;
    else if (family(key) === family(BATTLER_RECORDS_KEY)) summary.battler = true;
    else if ([DELVE_STORAGE_KEY, DAILY_DELVE_STORAGE_KEY].some((k) => family(k) === family(key)))
      summary.delve = true;
    else if (campaign) campaigns.add(campaign[1]);
    else if (book) books.add(book[1]);
  }
  return { books: books.size, campaigns: campaigns.size, ...summary };
}

/**
 * Replaces everything the reader keeps in this browser with a backup's data. The reader's keys
 * that the backup doesn't have are removed; other apps' keys are left alone. The old data is
 * removed before the new data is written, so a backup that fits in storage on its own doesn't
 * fail for lack of room beside it. If storage refuses a write, the old data is put back.
 *
 * @returns Whether the backup was restored. When `false`, the old data is back as it was, as far
 *   as storage allows.
 */
export function restoreBackup(backup: Backup): boolean {
  let previous: BackupData;
  try {
    previous = readData();
  } catch {
    return false;
  }
  const replace = (from: BackupData, to: BackupData) => {
    for (const key of Object.keys(from)) localStorage.removeItem(key);
    for (const [key, value] of Object.entries(to)) localStorage.setItem(key, value);
  };
  try {
    replace(previous, backup.data);
    return true;
  } catch {
    try {
      replace(readData(), previous);
    } catch {
      // Storage refused the old data too; nothing more can be done.
    }
    return false;
  }
}
