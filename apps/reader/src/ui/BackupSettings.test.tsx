// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18n from '../i18n/config';
import { currentFormatters } from '../i18n/formatters';
import { BACKUP_APP } from './dataBackup';
import { BackupSettings } from './BackupSettings';

let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
let onRestored: ReturnType<typeof vi.fn<() => void>>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
  onRestored = vi.fn<() => void>();
  act(() => root.render(<BackupSettings onRestored={onRestored} />));
});

afterEach(() => {
  act(() => root.unmount());
  node.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Returns everything in `localStorage`, by key. */
function stored(): Record<string, string> {
  return Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, index) => {
      const key = localStorage.key(index)!;
      return [key, localStorage.getItem(key)!];
    }),
  );
}

/** Returns the button with the given text. */
function button(text: string) {
  const found = [...node.querySelectorAll('button')].find((entry) => entry.textContent === text);
  if (!found) throw new Error(`Missing button: ${text}`);
  return found;
}

/** Picks a file in the restore field, as the browser's file chooser would. */
async function pick(name: string, text: string) {
  const input = node.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', {
    configurable: true,
    // jsdom's files have no text(), which browsers give them.
    value: [
      Object.assign(new File([text], name, { type: 'application/json' }), {
        text: async () => text,
      }),
    ],
  });
  await act(async () => {
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

/** Clicks the Back up button and returns the downloaded file's name and text. */
async function backUp() {
  let blob: Blob | undefined;
  // jsdom has no object URLs.
  Object.assign(URL, {
    createObjectURL: (value: Blob) => {
      blob = value;
      return 'blob:backup';
    },
    revokeObjectURL: () => {},
  });
  let name = '';
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    name = this.download;
  });
  act(() => button(i18n.t('app.backup.backUp')).click());
  const text = await new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.readAsText(blob!);
  });
  return { name, text };
}

/** Returns catalog text as `<Trans>` shows it, without the tags that mark its values. */
const shown = (text: string) => text.replace(/<[^>]*>/g, '');

const confirmPanel = () => node.querySelector('[role="group"]');
const status = () => node.querySelector('[role="status"]')?.textContent;
const alert = () => node.querySelector('[role="alert"]')?.textContent;

describe('backing up and restoring from Reading settings', () => {
  it('downloads every reader key and restores it after asking, in a browser with other data', async () => {
    localStorage.setItem('litrpg-cyoa:sunken-vault:auto', '{"state":"vault"}');
    localStorage.setItem('litrpg-cyoa:campaign:tidewardens:auto', '{"save":{}}');
    localStorage.setItem('litrpg-cyoa-battler-records:v1', '{}');
    localStorage.setItem('litrpg-cyoa:reading-settings', '{"theme":"dark"}');
    localStorage.setItem('sub-killer:other', 'kept');
    const before = stored();

    const { name, text } = await backUp();
    expect(name).toMatch(/^litrpg-cyoa-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(status()).toBe(shown(i18n.t('app.backup.backedUp', { file: name })));
    const file = JSON.parse(text);
    expect(Object.keys(file)).toEqual(['app', 'schemaVersion', 'exportedAt', 'data']);
    expect(file.data).not.toHaveProperty('sub-killer:other');

    localStorage.clear();
    localStorage.setItem('litrpg-cyoa:sunken-vault:auto', '{"state":"newer"}');
    localStorage.setItem('litrpg-cyoa:little-trail:auto', '{"state":"only here"}');
    localStorage.setItem('sub-killer:other', 'kept');
    await pick(name, text);

    const panel = confirmPanel();
    expect(panel?.querySelector('h4')?.textContent).toBe(i18n.t('app.backup.confirm.heading'));
    expect([...panel!.querySelectorAll('li')].map((item) => item.textContent)).toEqual([
      i18n.t('app.backup.confirm.books', { count: 1, number: '1' }),
      i18n.t('app.backup.confirm.campaigns', { count: 1, number: '1' }),
      i18n.t('app.backup.confirm.battler'),
      i18n.t('app.backup.confirm.settings'),
    ]);
    expect(document.activeElement).toBe(button(i18n.t('app.backup.confirm.cancel')));
    expect(localStorage.getItem('litrpg-cyoa:little-trail:auto')).toBe('{"state":"only here"}');

    act(() => button(i18n.t('app.backup.confirm.restore')).click());
    expect(stored()).toEqual(before);
    expect(onRestored).toHaveBeenCalledOnce();
    expect(confirmPanel()).toBeNull();
    const date = currentFormatters().dateTime(new Date(file.exportedAt));
    expect(status()).toBe(shown(i18n.t('app.backup.restored', { date })));
    expect(document.activeElement).toBe(button(i18n.t('app.backup.restore')));
  });

  it('changes nothing when the reader cancels', async () => {
    localStorage.setItem('litrpg-cyoa:sunken-vault:1', 'save');
    const { name, text } = await backUp();
    localStorage.setItem('litrpg-cyoa:sunken-vault:1', 'later save');
    await pick(name, text);
    act(() => button(i18n.t('app.backup.confirm.cancel')).click());
    expect(confirmPanel()).toBeNull();
    expect(stored()).toEqual({ 'litrpg-cyoa:sunken-vault:1': 'later save' });
    expect(onRestored).not.toHaveBeenCalled();
  });

  const backupOf = (fields: object) =>
    JSON.stringify({
      app: BACKUP_APP,
      schemaVersion: 1,
      exportedAt: '2026-12-28T10:00:00.000Z',
      data: { 'litrpg-cyoa:sunken-vault:1': 'from the file' },
      ...fields,
    });

  it.each([
    ['a damaged file', '{"app": "litrpg-cyoa", ', 'malformed', {}],
    ['another app’s backup', backupOf({ app: 'sub-killer' }), 'otherApp', { app: 'sub-killer' }],
    ['a newer format', backupOf({ schemaVersion: 2 }), 'newerSchema', {}],
  ] as const)(
    'refuses %s without asking or changing anything',
    async (_name, text, reason, values) => {
      localStorage.setItem('litrpg-cyoa:sunken-vault:1', 'save');
      await pick('#4 notes backup!.json', text);
      expect(confirmPanel()).toBeNull();
      expect(alert()).toBe(
        shown(
          i18n.t(`app.backup.refused.${reason}`, {
            file: '#4 notes backup!.json',
            app: '',
            ...values,
          }),
        ),
      );
      // The file and app names keep their own direction and aren't translated.
      const names = [...node.querySelectorAll('[role="alert"] bdi[translate="no"]')];
      expect(names.map((entry) => entry.textContent)).toEqual([
        '#4 notes backup!.json',
        ...('app' in values ? [values.app] : []),
      ]);
      expect(stored()).toEqual({ 'litrpg-cyoa:sunken-vault:1': 'save' });
      expect(onRestored).not.toHaveBeenCalled();
    },
  );
});
