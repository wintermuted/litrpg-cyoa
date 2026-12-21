import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  applyStatus,
  combatAction,
  jumpToPassage,
  newGame,
  rollCheck,
  type GameState,
} from '@litrpg-cyoa/engine';
import { compileBooks } from '../build/compileBooks';
import { deriveCues, musicFor } from './cues';

const { books } = compileBooks(
  fileURLToPath(new URL('../../../../books', import.meta.url)),
  fileURLToPath(new URL('../../public', import.meta.url)),
);
const book = books.find((b) => b.slug === 'sunken-vault')!;
const at = (passage: string) => jumpToPassage(book, newGame(book, 1), passage);

describe('sound cues', () => {
  it('follows combat outcomes, level-ups and endings from real moves', () => {
    const fight = at('vault');
    const missed = combatAction(book, fight, { kind: 'attack' }, 'min');
    expect(deriveCues(fight, missed, { kind: 'combat', action: 'attack' })).toEqual([
      'miss',
      'check-fail',
    ]);

    const won = combatAction(book, fight, { kind: 'attack' }, 'max');
    expect(deriveCues(fight, won, { kind: 'combat', action: 'attack' })).toEqual([
      'hit',
      'check-success',
      'victory',
      'level-up',
    ]);

    const ascent = at('ascent');
    const escaped = rollCheck(book, ascent, 0, 'max');
    expect(deriveCues(ascent, escaped, { kind: 'check' })).toEqual([
      'dice',
      'check-success',
      'ending',
    ]);
    expect(deriveCues(ascent, rollCheck(book, ascent, 0, 'min'), { kind: 'check' })).toEqual([
      'dice',
      'check-fail',
    ]);
  });

  it('plays one stinger for a defeat and marks damage taken in ongoing fights', () => {
    const fight = at('vault');
    const hurt: GameState = structuredClone(fight);
    hurt.stats.hp -= 2;
    hurt.combat = {
      ...fight.combat!,
      round: 1,
      log: [{ round: 1, key: 'log.itemHealed', params: { item: 'Healing potion', amount: 0 } }],
    };
    expect(deriveCues(fight, hurt, { kind: 'combat', action: 'item' })).toEqual(['heal', 'hurt']);

    const defeated: GameState = structuredClone(at('death'));
    defeated.scene.combatLog = [
      { round: 1, key: 'log.playerMiss', params: { hit: 3, defense: 11 } },
      {
        round: 1,
        key: 'log.enemyHit',
        params: { name: 'Vault goblin', hit: 15, defense: 13, damage: 2 },
      },
      { round: 1, key: 'log.playerDefeated' },
    ];
    expect(deriveCues(fight, defeated, { kind: 'combat', action: 'attack' })).toEqual([
      'miss',
      'defeat',
    ]);
    expect(deriveCues(fight, at('vault_door'), { kind: 'combat', action: 'flee' })).toEqual([
      'flee',
    ]);
  });

  it('uses the status damage outcome instead of the action that never happened', () => {
    const fight = at('vault');
    if (!fight.combat) throw new Error('Expected combat');
    applyStatus(fight.combat, 'enemy', { kind: 'bleed', rounds: 1, amount: fight.combat.hp });
    const won = combatAction(book, fight, { kind: 'flee' });
    expect(deriveCues(fight, won, { kind: 'combat', action: 'flee' })).toContain('victory');
    applyStatus(fight.combat, 'player', { kind: 'poison', rounds: 1, amount: fight.stats.hp });
    const lost = combatAction(book, fight, { kind: 'attack' });
    expect(deriveCues(fight, lost, { kind: 'combat', action: 'attack' })).toEqual(['defeat']);
  });
});

describe('music selection', () => {
  it('prefers combat, then passage overrides, then the book default, then the app default', () => {
    const scored = {
      ...book,
      audio: { music: 'beach-where-dreams-die', combat: null, passages: { pews: 'tomb-ambience' } },
    };
    expect(musicFor(scored, at('vault'))).toBeNull();
    expect(musicFor(scored, at('pews'))).toBe('tomb-ambience');
    expect(musicFor(scored, at('chapel'))).toBe('beach-where-dreams-die');
    expect(musicFor(scored, null)).toBe('beach-where-dreams-die');
    const plain = { ...book, audio: undefined };
    expect(musicFor(plain, at('vault'))).toBe('battle-theme-a');
    expect(musicFor(plain, at('chapel'))).toBe('tomb-ambience');
  });
});
