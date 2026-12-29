import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { OfflineStatus } from './OfflineStatus';

vi.mock('virtual:pwa-register/react', () => ({ useRegisterSW: vi.fn() }));

const updateServiceWorker = vi.fn();

function renderStatus(offlineReady: boolean, needRefresh: boolean, moved?: boolean) {
  vi.mocked(useRegisterSW).mockReturnValue({
    offlineReady: [offlineReady, vi.fn()],
    needRefresh: [needRefresh, vi.fn()],
    updateServiceWorker,
  });
  return renderToStaticMarkup(<OfflineStatus moved={moved} />);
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

  it("says the app has moved in the old address's last release, so readers take the update", () => {
    const html = renderStatus(true, true, true);
    expect(html).toContain('Lit RPG Adventures has moved to a new address');
    expect(html).toContain('Reload to update');
    expect(renderStatus(true, true)).not.toContain('has moved');
  });
});
