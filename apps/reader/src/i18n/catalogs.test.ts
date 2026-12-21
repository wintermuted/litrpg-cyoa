import { expect, test } from 'vitest';
import { checkCatalogs, readSourceFiles } from './catalog-check';
import { resources } from './config';
import { PSEUDO_LOCALES } from './pseudo-locale';

// Fails on a key the reader's code uses that English lacks, and on any shipped language whose
// keys, plural forms or {{variables}} don't match English. The pseudo-locales are generated.
test('every key the reader uses is in English, and every language matches English', async () => {
  const files = await readSourceFiles('src');
  expect(
    checkCatalogs({
      resources,
      files,
      ignoreLanguages: [PSEUDO_LOCALES.accented, PSEUDO_LOCALES.rtl],
    }),
  ).toEqual([]);
});
