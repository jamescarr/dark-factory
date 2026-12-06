import type { Act } from '../act';
import { held, heldItem, heldRefusal } from '../held';
import { REASONS } from '../reasons';
import { emit } from '../world';

const TUNING = { minutes: 5 };

/**
 * The player merges a held change, whatever has or has not been found in it. A merged change stays
 * where it is, as it does when a merge part finishes it, and is never merged twice.
 */
export const merge: Act = {
  name: 'merge',
  tuning: TUNING,
  refuses(world, args) {
    const why = heldRefusal(world, args);
    if (why !== null) return why;
    const item = heldItem(world, args)!;
    if (item.type !== 'change') return REASONS.notAChange;
    return item.merged ? REASONS.changeMerged : null;
  },
  blocked(world) {
    for (const id of held(world)) if (world.items.get(id)?.type === 'change') return REASONS.changesMerged;
    return REASONS.noChangeHeld;
  },
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const change = heldItem(world, args);
    if (change?.type !== 'change') return;
    change.merged = true;
    emit(world, 'item', { op: 'merged', id: change.id, by: 'hand' });
  },
};
