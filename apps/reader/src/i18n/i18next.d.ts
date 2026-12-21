import 'i18next';
import type en from './locales/en';

// Types every t() key against the English catalog, so a key that's missing from it fails typecheck.
declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: typeof en };
  }
}
