import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { compileBooks, unknownTracks } from '../build/compileBooks';
import { MUSIC, SOUND_EFFECTS } from './catalog';

const publicDir = fileURLToPath(new URL('../../public/', import.meta.url));
const assets = [...Object.values(MUSIC), ...Object.values(SOUND_EFFECTS)];

describe('audio catalog', () => {
  it('ships exactly the catalogued files, each with a credited open license', () => {
    const credits = fs.readFileSync(new URL('../ui/Credits.tsx', import.meta.url), 'utf8');
    for (const asset of assets) {
      expect(fs.existsSync(path.join(publicDir, asset.file)), asset.file).toBe(true);
      expect(['CC0 1.0', 'CC BY 3.0', 'CC BY 4.0']).toContain(asset.source.license);
      expect(credits, asset.file).toContain(asset.source.url);
    }
    const shipped = fs
      .readdirSync(path.join(publicDir, 'audio'), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path.relative(publicDir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'),
      );
    expect(shipped.sort()).toEqual(assets.map((asset) => asset.file).sort());
  });

  it('rejects book tracks missing from the catalog', () => {
    const { books } = compileBooks(
      fileURLToPath(new URL('../../../../books', import.meta.url)),
      fileURLToPath(new URL('../../public', import.meta.url)),
    );
    const book = books[0];
    expect(unknownTracks(book)).toEqual([]);
    expect(
      unknownTracks({ ...book, audio: { music: 'tomb-ambience', passages: { x: 'missing' } } }),
    ).toEqual([expect.stringContaining("'audio.passages.x' names unknown track 'missing'")]);
  });
});
