import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { OfflineStatus } from './OfflineStatus';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

const updateServiceWorker = vi.fn();

function renderStatus(offlineReady: boolean, needRefresh: boolean) {
  vi.mocked(useRegisterSW).mockReturnValue({
    offlineReady: [offlineReady, vi.fn()],
    needRefresh: [needRefresh, vi.fn()],
    updateServiceWorker,
  });
  return renderToStaticMarkup(<OfflineStatus />);
}

beforeEach(() => vi.clearAllMocks());

describe('offline notifications', () => {
  it('does not claim offline readiness before the worker finishes installing', () => {
    expect(renderStatus(false, false)).toBe('');
    expect(updateServiceWorker).not.toHaveBeenCalled();
  });

  it('announces the cached library without suggesting an update', () => {
    const html = renderStatus(true, false);
    expect(html).toContain('role="status"');
    expect(html).toContain('Ready offline.');
    expect(html).toContain('Dismiss');
    expect(html).not.toContain('Reload to update');
  });

  it('prioritizes an update prompt, with deferral and no automatic activation', () => {
    const html = renderStatus(true, true);
    expect(html).toContain('Update available.');
    expect(html).toContain('Reload to update');
    expect(html).toContain('Later');
    expect(html).not.toContain('Ready offline.');
    expect(html).not.toContain('role="dialog"');
    expect(updateServiceWorker).not.toHaveBeenCalled();
  });
});
