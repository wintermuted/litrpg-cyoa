import { useCallback, useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Shows a dismissible notice when the reader is ready offline, an update is waiting, or offline
 * setup failed, and lets the user reload to update. Registers the service worker and checks for
 * updates when the browser comes back online or the tab becomes visible. Renders nothing when
 * there is nothing to report.
 */
export function OfflineStatus() {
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
    <aside className="offline-status" aria-label="Offline reader">
      <p role="status">
        {needRefresh
          ? 'Update available. Reload when you reach a stopping point; open reader tabs will reload. Your saves stay on this device.'
          : error
            ? 'Offline setup or update check failed. You can keep reading; reconnect and reload to retry.'
            : 'Ready offline. This library, its books and portraits are saved on this device.'}
      </p>
      {needRefresh && error && (
        <p role="alert">Could not activate the update. Keep reading and reload to retry.</p>
      )}
      {needRefresh && (
        <button type="button" onClick={() => updateServiceWorker(true).catch(reportError)}>
          Reload to update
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
        {needRefresh ? 'Later' : 'Dismiss'}
      </button>
    </aside>
  );
}
