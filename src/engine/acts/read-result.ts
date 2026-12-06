import type { Act } from '../act';
import { held, heldItem, heldRefusal } from '../held';
import { look, noted } from '../lens';
import { QUALITY, type Change, type Item, type Quality } from '../item';
import { REASONS, type Reason } from '../reasons';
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

/** Why the player cannot read this item: a change not yet merged and not yet read at its current attempt. */
function unread(item: Item, read: ReadonlyMap<number, number>): Reason | null {
  if (item.type !== 'change') return REASONS.notAChange;
  if (item.merged) return REASONS.changeMerged;
  return read.get(item.id) === item.attempt ? REASONS.alreadyRead : null;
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
  refuses(world, args) {
    return heldRefusal(world, args) ?? unread(heldItem(world, args)!, world.hand.read);
  },
  blocked(world) {
    for (const id of held(world)) if (world.items.get(id)?.type === 'change') return REASONS.changesDone;
    return REASONS.noChangeHeld;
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
