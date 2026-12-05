import type { Act } from '../act';
import { draw, drawKey } from '../draw';
import { NEEDS } from '../market';
import { emit } from '../world';

const TUNING = { minutes: 30 };

const DIFFICULTY = drawKey('ticket.difficulty');

/** True when `need` names one of the needs that exist. */
const isNeed = (need: unknown): need is number => typeof need === 'number' && Number.isInteger(need) && need >= 0 && need < NEEDS;

/**
 * The player writes a ticket by hand. It takes half an hour. The player may say which need the
 * ticket answers, as `need`; without one the ticket answers none. A need that does not exist
 * refuses the act. The ticket lands on the desk, held; how hard its work is, is drawn from the
 * seed and the ticket and is never shown.
 */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  accepts: (_world, args) => args.need === undefined || isNeed(args.need),
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const id = world.nextItemId++;
    const difficulty = Math.round(draw(world.seed, DIFFICULTY, id) * 100) / 100;
    const answers: Record<string, number> = isNeed(args.need) ? { need: args.need } : {};
    world.items.set(id, { id, type: 'ticket', difficulty, ...answers });
    world.hand.desk.push(id);
    emit(world, 'ticket written', { by: 'hand', id, difficulty, ...answers });
  },
};
