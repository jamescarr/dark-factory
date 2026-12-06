import type { Act } from '../act';
import { draw, drawKey } from '../draw';
import { heldItem, heldRefusal, take } from '../held';
import type { ActArgs } from '../input';
import { REASONS } from '../reasons';
import { isNeed } from '../request';
import { emit, type World } from '../world';

const TUNING = { minutes: 30 };

const DIFFICULTY = drawKey('ticket.difficulty');

/**
 * Puts a new ticket on the desk, held, and returns its id. With `item`, a held request, the ticket
 * is that request turned into work: it keeps the request's number and answers the need the request
 * does. Otherwise the player may say which need the ticket answers, as `need`; without one the
 * ticket answers none. How hard its work is, is drawn from the seed and the ticket and is never
 * shown. A ticket is a record of numbers.
 */
export function makeTicket(world: World, args: ActArgs): number {
  const found = args.item === undefined ? null : heldItem(world, args);
  const request = found?.type === 'request' ? found : null;
  if (request) take(world, request.id);
  const id = request ? request.id : world.nextItemId++;
  const difficulty = Math.round(draw(world.seed, DIFFICULTY, id) * 100) / 100;
  const need = request ? request.need : isNeed(args.need) ? args.need : undefined;
  const answers: Record<string, number> = need === undefined ? {} : { need };
  world.items.set(id, { id, type: 'ticket', difficulty, ...answers });
  world.hand.desk.push(id);
  emit(world, 'ticket written', { by: 'hand', id, difficulty, ...(request ? { request: true } : {}), ...answers });
  return id;
}

/**
 * The player writes a ticket by hand, from a held request when the act names one with `item`. It
 * takes half an hour. A `need` that does not exist refuses the act, and so does an `item` that is
 * not a held request. The ticket lands on the desk, held.
 */
export const writeTicket: Act = {
  name: 'write ticket',
  tuning: TUNING,
  prefersWaiting: true,
  refuses(world, args) {
    if (args.item !== undefined) return heldRefusal(world, args) ?? (heldItem(world, args)!.type === 'request' ? null : REASONS.notARequest);
    return args.need === undefined || isNeed(args.need) ? null : REASONS.noSuchNeed;
  },
  minutes: () => TUNING.minutes,
  apply: (world, args) => void makeTicket(world, args),
};
