import { beforeEach } from 'vitest';
import i18n, { sourceLanguage } from './config';

// Tests run in English unless they switch language themselves, so English selectors keep working.
beforeEach(async () => {
  if (i18n.language !== sourceLanguage) await i18n.changeLanguage(sourceLanguage);
});
