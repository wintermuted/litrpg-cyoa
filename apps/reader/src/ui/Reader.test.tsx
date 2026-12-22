// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compileBook } from '@litrpg-cyoa/engine';
import i18n from '../i18n/config';
import { Reader } from './Reader';

const result = compileBook('notice-book', 'title: Notice book\nstart: start', [
  { file: 'story.md', text: '## start\nThe story begins.' },
]);
if (!result.book) throw new Error(result.errors.join('\n'));
const book = result.book;

describe('reader notices', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    window.history.replaceState(null, '', '/#/book/notice-book?slot=2');
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('translates the missing save slot notice again when the language changes', async () => {
    act(() => root.render(<Reader book={book} resumeSlot="2" reducedMotion={false} />));
    const notice = () => container.querySelector('.notice')?.textContent;
    expect(notice()).toBe('That save slot is no longer available.');
    await act(() => i18n.changeLanguage('en-XA'));
    expect(notice()).toBe(i18n.t('reader.notices.slotUnavailable'));
    expect(notice()).not.toBe('That save slot is no longer available.');
  });
});
