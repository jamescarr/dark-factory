import type { Act } from '../act';
import { draw, drawKey } from '../draw';
import type { ActArgs } from '../input';
import { NEEDS } from '../market';
import { REASONS } from '../reasons';
import { emit, type World } from '../world';

const TUNING = { minutes: 30 };

const DIFFICULTY = drawKey('ticket.difficulty');

/** True when `need` names one of the needs that exist. */
const isNeed = (need: unknown): need is number => typeof need === 'number' && Number.isInteger(need) && need >= 0 && need < NEEDS;

/**
 * Puts a new ticket on the desk, held, and returns its id. The player may say which need the
 * ticket answers, as `need`; without one the ticket answers none. How hard its work is, is drawn
 * from the seed and the ticket and is never shown. A ticket is a record of numbers.
 */
export function makeTicket(world: World, args: ActArgs): number {
  const id = world.nextItemId++;
  const difficulty = Math.round(draw(world.seed, DIFFICULTY, id) * 100) / 100;
  const answers: Record<string, number> = isNeed(args.need) ? { need: args.need } : {};
  world.items.set(id, { id, type: 'ticket', difficulty, ...answers });
  world.hand.desk.push(id);
  emit(world, 'ticket written', { by: 'hand', id, difficulty, ...answers });
  return id;
}

/**
 * The player writes a ticket by hand. It takes half an hour. A `need` that does not exist refuses
 * the act. The ticket lands on the desk, held.
 */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  refuses: (_world, args) => (args.need === undefined || isNeed(args.need) ? null : REASONS.noSuchNeed),
  minutes: () => TUNING.minutes,
  apply: (world, args) => void makeTicket(world, args),
};
