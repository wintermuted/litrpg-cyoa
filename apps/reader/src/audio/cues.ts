import type { BookDef, CombatAction, GameState } from '@litrpg-cyoa/engine';
import { DEFAULT_COMBAT_MUSIC, DEFAULT_MUSIC, type Cue } from './catalog';

/** A player move that should be heard. Undo, loads and debug jumps are silent. */
export type Move =
  | { kind: 'choice' }
  | { kind: 'check' }
  | { kind: 'combat'; action: CombatAction['kind'] }
  | { kind: 'trade'; trade: 'buy' | 'sell' }
  | { kind: 'equip' };

const STINGERS: Cue[] = ['victory', 'defeat', 'flee'];

/**
 * Returns the sound effects for one move, in play order, by comparing the states around it.
 *
 * @param prev - The state before the move.
 * @param next - The state after the move.
 * @param move - The move the player made.
 */
export function deriveCues(prev: GameState, next: GameState, move: Move): Cue[] {
  const cues: Cue[] = [];
  switch (move.kind) {
    case 'choice':
      cues.push('choice');
      break;
    case 'check':
      cues.push('dice');
      if (next.scene.lastRoll)
        cues.push(next.scene.lastRoll.success ? 'check-success' : 'check-fail');
      break;
    case 'trade':
      cues.push(move.trade);
      break;
    case 'equip':
      cues.push('equip');
      break;
    case 'combat': {
      if (!prev.combat) break;
      const round = prev.combat.round + 1;
      const log = next.combat?.log ?? next.scene.combatLog ?? [];
      const thisRound = log.filter((line) => line.startsWith(`Round ${round}: `));
      if (move.action === 'attack') {
        const attack = thisRound.find((line) =>
          /^Round \d+: (?:Target \d+ \(.*?\): )?Attack /.test(line),
        );
        if (attack) cues.push(attack.includes('dealt') ? 'hit' : 'miss');
        if (attack?.includes(': critical hit, ')) cues.push('check-success');
        else if (attack?.includes(': fumble, ')) cues.push('check-fail');
      } else if (move.action === 'item' && thisRound.some((line) => line.includes(': restored ')))
        cues.push('heal');
      if (next.combat) {
        if (next.stats.hp < prev.stats.hp) cues.push('hurt');
      } else if (thisRound.some((line) => /^Round \d+: Enemy retreat: /.test(line)))
        cues.push('victory');
      else if (thisRound.some((line) => line.endsWith('You were defeated.'))) cues.push('defeat');
      else if (
        (!thisRound.length && move.action === 'flee') ||
        thisRound.some((line) => /^Round \d+: Flee .*: escaped\.$/.test(line))
      )
        cues.push('flee');
      else cues.push('victory');
      break;
    }
  }
  if (next.level > prev.level) cues.push('level-up');
  if (next.scene.ending && !prev.scene.ending && !cues.some((cue) => STINGERS.includes(cue)))
    cues.push('ending');
  return cues;
}

/** Returns the book's track, or the fallback when the book leaves it out. `null` means silence. */
const pick = (track: string | null | undefined, fallback: string) =>
  track === undefined ? fallback : track;

/**
 * Returns the music track id for the current screen, or `null` for silence.
 *
 * @param book - The book being read, whose `audio` settings choose the tracks.
 * @param state - The current game, or `null` before a game starts.
 */
export function musicFor(book: BookDef, state: GameState | null): string | null {
  const audio = book.audio;
  if (state?.combat) return pick(audio?.combat, DEFAULT_COMBAT_MUSIC);
  const passages = audio?.passages;
  if (state && passages && Object.hasOwn(passages, state.scene.passageId))
    return passages[state.scene.passageId];
  return pick(audio?.music, DEFAULT_MUSIC);
}
