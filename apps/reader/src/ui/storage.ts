import type { GameState } from '@litrpg-cyoa/engine';

export const AUTOSAVE = 'auto';
export const AUTOSAVE_BACKUP = 'auto-backup';
export const SLOTS = ['1', '2', '3'];

export interface SaveEnvelope {
  savedAt: string;
  state: GameState;
}

const key = (slug: string, slot: string) => `litrpg-cyoa:${slug}:${slot}`;

export function writeSave(slug: string, slot: string, state: GameState): boolean {
  try {
    const envelope: SaveEnvelope = { savedAt: new Date().toISOString(), state };
    localStorage.setItem(key(slug, slot), JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

/** Returns raw, unvalidated save data. Pass `state` through checkSave() before using it. */
export function readSave(slug: string, slot: string): SaveEnvelope | null {
  try {
    const raw = localStorage.getItem(key(slug, slot));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SaveEnvelope;
    return parsed && typeof parsed === 'object' && parsed.state ? parsed : null;
  } catch {
    return null;
  }
}

export function deleteSave(slug: string, slot: string): void {
  try {
    localStorage.removeItem(key(slug, slot));
  } catch {
    // Storage unavailable; nothing to delete.
  }
}
