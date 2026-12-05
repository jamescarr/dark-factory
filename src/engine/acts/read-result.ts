import type { Act } from '../act';
import { heldItem } from '../held';
import { look, noted } from '../lens';
import { QUALITY, type Change, type Quality } from '../item';
import { emit } from '../world';

/** The player's lens is a name of its own: no gate shares its draws. */
const LENS = 'hand';

const TUNING = {
  /** Reading closely is the slowest check there is. */
  minutes: 60,
  /** Chance of catching a defect, per quality field: higher than any gate's. */
  correctness: 0.85,
  fit: 0.9,
  operability: 0.75,
  maintainability: 0.8,
  falsePositiveRate: 0,
  /** A failure the player names, the player names exactly. */
  precision: 1,
};

const RATES: Quality = TUNING;

/** A held change the player has not yet read at its current attempt. */
function unread(change: Change | null, read: ReadonlyMap<number, number>): change is Change {
  return change !== null && !change.merged && read.get(change.id) !== change.attempt;
}

/**
 * The player reads a held change through the player's own lens, the sharpest and the slowest.
 * What it finds goes into the change's failure report. The change stays where it is; whether to
 * merge it or prompt it again is the next act. A change read once is not read again until it is
 * rerolled.
 */
export const readResult: Act = {
  name: 'read result',
  tuning: TUNING,
  accepts(world, args) {
    const item = heldItem(world, args);
    return unread(item?.type === 'change' ? item : null, world.hand.read);
  },
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const change = heldItem(world, args) as Change;
    const seen = look(world.seed, LENS, RATES, TUNING.falsePositiveRate, change);
    const failed = seen.fields.length > 0 || seen.falsePositive;
    const named = failed ? noted(change, TUNING.precision, seen) : new Set<string>();
    world.hand.read.set(change.id, change.attempt);
    const data: Record<string, number | string | boolean> = {
      op: 'read',
      id: change.id,
      by: 'hand',
      attempt: change.attempt,
      failed,
      falsePositive: seen.falsePositive,
    };
    for (const field of QUALITY) data[field] = named.has(field);
    emit(world, 'item', data);
  },
};
