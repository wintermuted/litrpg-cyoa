// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { compileBook, newGame } from '@litrpg-cyoa/engine';
import { beforeAll, expect, it, vi } from 'vitest';
import { SaveMenu } from './SaveMenu';

const result = compileBook('saves', 'title: Saves\nstart: start\n', [
  { file: 'story.md', text: '## start\nThe end.' },
]);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

// jsdom has no modal dialogs, so these stand in for the browser's. The page checks in e2e/ cover
// the real focus behavior.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

it('closes on a backdrop click but not on a click inside the dialog', () => {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  const onClose = vi.fn();
  try {
    act(() =>
      root.render(<SaveMenu book={book} state={null} onLoad={() => {}} onClose={onClose} />),
    );
    const dialog = node.querySelector('dialog')!;
    dialog.getBoundingClientRect = () =>
      ({ left: 100, top: 100, right: 400, bottom: 300 }) as DOMRect;
    const click = (target: Element, clientX: number, clientY: number) =>
      act(() => {
        target.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY }));
      });
    click(dialog.querySelector('h2')!, 150, 150);
    // The dialog's own padding is inside its box.
    click(dialog, 105, 105);
    expect(onClose).not.toHaveBeenCalled();
    click(dialog, 20, 20);
    expect(onClose).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    node.remove();
  }
});

it('shows the turn of a save whose time is missing instead of failing to open', () => {
  localStorage.setItem('litrpg-cyoa:saves:1', JSON.stringify({ state: newGame(book, 1) }));
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  try {
    act(() =>
      root.render(<SaveMenu book={book} state={null} onLoad={() => {}} onClose={() => {}} />),
    );
    expect(node.querySelector('.slots li .muted')?.textContent).toBe('Turn 1');
  } finally {
    act(() => root.unmount());
    node.remove();
    localStorage.clear();
  }
});
