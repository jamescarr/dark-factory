import type { Act } from '../act';
import { discard } from '../factory';
import { held, heldItem, heldRefusal, take } from '../held';
import { REASONS } from '../reasons';
import { emit } from '../world';

const TUNING = { minutes: 5 };

/**
 * The player drops a held request: it leaves the backlog for good, and whatever it was worth is
 * never built. It takes five minutes. An `item` that is not a held request refuses the act.
 */
export const dropRequest: Act = {
  name: 'drop request',
  tuning: TUNING,
  refuses(world, args) {
    const refused = heldRefusal(world, args);
    if (refused) return refused;
    return heldItem(world, args)!.type === 'request' ? null : REASONS.notARequest;
  },
  blocked: world => (held(world).next().done ? REASONS.nothingHeld : REASONS.notARequest),
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const id = args.item as number;
    take(world, id);
    discard(world, 0, id);
    emit(world, 'request', { op: 'dropped', id, by: 'hand' });
  },
};
