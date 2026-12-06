import type { Act } from '../act';
import { heldItem, heldRefusal, launch, noWorkerReason, workerRefusal } from '../held';
import type { ActArgs } from '../input';
import { REASONS } from '../reasons';
import type { World } from '../world';
import { makeTicket, writeTicket } from './write-ticket';

const TUNING = { minutes: 20, clarity: 1 };

/** The oldest ticket on the desk a prompt that names none may take: one that answers the need it names, or any when it names no need. */
function deskTicket(world: World, args: ActArgs): number | null {
  for (const id of world.hand.desk) {
    const item = world.items.get(id);
    if (item?.type === 'ticket' && (args.need === undefined || item.need === args.need)) return id;
  }
  return null;
}

/**
 * The player starts a run on a worker with a free place. The prompt carries the player's intent
 * whole, so the run gets full spec clarity.
 *
 * With `item`, a held ticket is the one that runs. Without it the act runs the oldest ticket on
 * the desk that answers its `need` (any, when it names none), so a ticket written just before it
 * is not left behind; with none there it writes a ticket of its own (see `write ticket`, with the
 * same `need`) and starts the run on it, in one act that takes the time of both: one click, one
 * unit of work. Which of the two it is is settled when the hand picks the act up, and the act
 * takes the time of the work it does and no more.
 */
export const prompt: Act = {
  name: 'prompt',
  tuning: TUNING,
  prefersWaiting: true,
  refuses(world, args) {
    const why = workerRefusal(world, args, 'ticket');
    if (why !== null) return why;
    if (args.item === undefined) return writeTicket.refuses(world, args);
    return heldRefusal(world, args) ?? (heldItem(world, args)!.type === 'ticket' ? null : REASONS.notATicket);
  },
  blocked: world => noWorkerReason(world, 'ticket'),
  minutes: (world, args) => TUNING.minutes + (args.item === undefined && deskTicket(world, args) === null ? writeTicket.minutes(world, args) : 0),
  apply: (world, args) => launch(world, args.item === undefined ? { ...args, item: deskTicket(world, args) ?? makeTicket(world, args) } : args, TUNING.clarity),
};
