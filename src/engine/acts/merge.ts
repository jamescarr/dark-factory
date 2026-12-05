import type { Act } from '../act';
import { heldItem } from '../held';
import { emit } from '../world';

const TUNING = { minutes: 5 };

/**
 * The player merges a held change, whatever has or has not been found in it. A merged change stays
 * where it is, as it does when a merge part finishes it, and is never merged twice.
 */
export const merge: Act = {
  name: 'merge',
  tuning: TUNING,
  accepts(world, args) {
    const item = heldItem(world, args);
    return item?.type === 'change' && !item.merged;
  },
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const change = heldItem(world, args);
    if (change?.type !== 'change') return;
    change.merged = true;
    emit(world, 'item', { op: 'merged', id: change.id, by: 'hand' });
  },
};
