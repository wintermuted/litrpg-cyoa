// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovedNotice } from './MovedNotice';

let node: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  node = document.createElement('div');
  document.body.append(node);
  root = createRoot(node);
  act(() =>
    root.render(
      <MovedNotice moved={{ to: 'https://litrpg-cyoa.jnyeholt.io/', stopDate: '2027-03-29' }} />,
    ),
  );
});

afterEach(() => {
  act(() => root.unmount());
  node.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the moved notice', () => {
  it('names the new address as a link the reader chooses, and the day this one stops', () => {
    const notice = node.querySelector('aside')!;
    const heading = document.getElementById(notice.getAttribute('aria-labelledby')!)!;
    expect(heading.textContent).toBe('Lit RPG Adventures has moved to litrpg-cyoa.jnyeholt.io.');
    const link = notice.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://litrpg-cyoa.jnyeholt.io/');
    expect(link.querySelector('bdi[translate="no"]')?.textContent).toBe('litrpg-cyoa.jnyeholt.io');
    expect(notice.textContent).toContain('back it up here and restore it at the new address');
    expect(notice.querySelector('bdi:not([translate])')?.textContent).toBe('March 29, 2027');
    expect(document.querySelector('meta[http-equiv="refresh"]')).toBeNull();
  });

  it('downloads a backup and names the file', () => {
    localStorage.setItem('litrpg-cyoa:sunken-vault:1', '{}');
    vi.stubGlobal(
      'URL',
      class extends URL {
        static createObjectURL = vi.fn(() => 'blob:backup');
        static revokeObjectURL = vi.fn();
      },
    );
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const button = [...node.querySelectorAll('button')].find(
      (entry) => entry.textContent === 'Back up your progress',
    )!;
    act(() => button.click());
    expect(click).toHaveBeenCalledOnce();
    const file = (click.mock.contexts[0] as HTMLAnchorElement).download;
    expect(file).toMatch(/^litrpg-cyoa-backup-\d{4}-\d{2}-\d{2}\.json$/);
    expect(node.querySelector('[role="status"]')?.textContent).toBe(
      `Downloading ${file}. Keep it somewhere safe.`,
    );
  });
});
