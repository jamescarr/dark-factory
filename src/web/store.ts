/** Saves in localStorage, one per seed, so opening another seed never overwrites a run. */
import { parseSave, type Save } from '../sim/game';

const keyFor = (seed: number) => `dark-factory:v1:seed:${seed}`;

export function load(seed: number): Save | null {
  try {
    return parseSave(localStorage.getItem(keyFor(seed)));
  } catch {
    // Storage blocked (private mode, disabled cookies): start fresh.
    return null;
  }
}

/** True only when the whole run was saved. When it does not fit, the layout alone is kept. */
export function save(s: Save): boolean {
  const key = keyFor(s.seed);
  try {
    localStorage.setItem(key, JSON.stringify(s));
    return true;
  } catch {
    // Over quota: fall through and keep the factory without its run.
  }
  try {
    localStorage.setItem(key, JSON.stringify({ ...s, t: 0, edits: [] }));
  } catch {
    // Storage unavailable: nothing to keep.
  }
  return false;
}
