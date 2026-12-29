import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Shows a dismissible notice when the reader is ready offline, an update is waiting, or offline
 * setup failed, and lets the user reload to update. Registers the service worker and checks for
 * updates when the browser comes back online or the tab becomes visible. Renders nothing when
 * there is nothing to report.
 */
export function OfflineStatus({
  moved = false,
}: {
  /**
   * Whether this is the old address's last release, whose update prompt says the app has moved.
   * Defaults to `false`.
   */
  moved?: boolean;
} = {}) {
  const { t } = useTranslation();
  const [error, setError] = useState(false);
  const registration = useRef<ServiceWorkerRegistration>();
  const reportError = useCallback((reason: unknown) => {
    console.error('Offline reader update failed:', reason);
    setError(true);
  }, []);
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, value) {
      registration.current = value;
    },
    onRegisterError: reportError,
  });

  useEffect(() => {
    const checkForUpdate = () => {
      if (navigator.onLine && document.visibilityState === 'visible') {
        registration.current?.update().catch(reportError);
      }
    };
    window.addEventListener('online', checkForUpdate);
    document.addEventListener('visibilitychange', checkForUpdate);
    return () => {
      window.removeEventListener('online', checkForUpdate);
      document.removeEventListener('visibilitychange', checkForUpdate);
    };
  }, [reportError]);

  if (!needRefresh && !offlineReady && !error) return null;

  return (
    <aside className="offline-status" aria-label={t('library.offline.label')}>
      <p role="status">
        {needRefresh
          ? moved
            ? t('library.offline.updateMoved')
            : t('library.offline.updateAvailable')
          : error
            ? t('library.offline.failed')
            : t('library.offline.ready')}
      </p>
      {needRefresh && error && <p role="alert">{t('library.offline.activateFailed')}</p>}
      {needRefresh && (
        <button type="button" onClick={() => updateServiceWorker(true).catch(reportError)}>
          {t('library.offline.reload')}
        </button>
      )}
      <button
        type="button"
        className="ghost"
        onClick={() => {
          setNeedRefresh(false);
          setOfflineReady(false);
          setError(false);
        }}
      >
        {needRefresh ? t('library.offline.later') : t('library.offline.dismiss')}
      </button>
    </aside>
  );
}
