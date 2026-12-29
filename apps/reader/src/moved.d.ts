/**
 * Where the app has moved, which vite.config.ts sets from the `MOVED_TO` and `MOVED_STOP_DATE`
 * build settings. `null` in every build but the old address's last release.
 */
declare const __MOVED__: import('./build/site').MovedSettings | null;
