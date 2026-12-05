import type { Act } from '../act';
import { draw, drawKey } from '../draw';
import { emit } from '../world';

const TUNING = { minutes: 30 };

const DIFFICULTY = drawKey('ticket.difficulty');

/**
 * The player writes a ticket by hand. It takes half an hour and has no preconditions. The ticket
 * lands on the desk, held; how hard its work is, is drawn from the seed and the ticket and is
 * never shown.
 */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  accepts: () => true,
  minutes: () => TUNING.minutes,
  apply(world) {
    const id = world.nextItemId++;
    const difficulty = Math.round(draw(world.seed, DIFFICULTY, id) * 100) / 100;
    world.items.set(id, { id, type: 'ticket', difficulty });
    world.hand.desk.push(id);
    emit(world, 'ticket written', { by: 'hand', id, difficulty });
  },
};
