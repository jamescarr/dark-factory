import type { Act } from '../act';
import { held, heldItem, heldRefusal } from '../held';
import { FULL_CLARITY, type Request } from '../item';
import { REASONS } from '../reasons';
import { emit } from '../world';

const TUNING = { minutes: 120 };

/**
 * The player works a held request over until nothing in it is left unsaid: its clarity goes to
 * full, so the ticket made from it, and every run on that ticket, is no longer held back by it. It
 * is the slowest thing the hand does to a request: two hours. An `item` that is not a held request,
 * or one that is already fully clear, refuses the act.
 */
export const refine: Act = {
  name: 'refine',
  tuning: TUNING,
  refuses(world, args) {
    const refused = heldRefusal(world, args);
    if (refused) return refused;
    const found = heldItem(world, args)!;
    if (found.type !== 'request') return REASONS.notARequest;
    return found.clarity < FULL_CLARITY ? null : REASONS.requestClear;
  },
  blocked(world) {
    for (const id of held(world)) if (world.items.get(id)?.type === 'request') return REASONS.requestsClear;
    return REASONS.noRequestHeld;
  },
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const request = heldItem(world, args) as Request;
    world.items.set(request.id, { ...request, clarity: FULL_CLARITY });
    emit(world, 'request', { op: 'refined', id: request.id, by: 'hand', clarity: FULL_CLARITY });
  },
};
