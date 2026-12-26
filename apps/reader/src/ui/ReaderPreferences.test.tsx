// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import '../i18n/config';
import { ReadingSettings } from './ReaderPreferences';
import { DEFAULT_SETTINGS } from './readingSettings';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

test('shows no language picker while the build has one language', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  act(() =>
    root.render(
      <ReadingSettings
        settings={DEFAULT_SETTINGS}
        onChange={vi.fn()}
        languages={['en']}
        onLanguageChange={vi.fn()}
      />,
    ),
  );
  expect(
    Array.from(container.querySelectorAll('label'), (label) => label.firstChild?.textContent),
  ).toEqual(['Text size', 'Line spacing', 'Theme', 'Motion']);
  act(() => root.unmount());
});
