import type { Act } from '../act';
import { heldItem, heldRefusal, launch, noWorkerReason, workerRefusal } from '../held';
import { REASONS } from '../reasons';
import { makeTicket, writeTicket } from './write-ticket';

const TUNING = { minutes: 20, clarity: 1 };

/**
 * The player starts a run on a worker with a free place. The prompt carries the player's intent
 * whole, so the run gets full spec clarity.
 *
 * With `item`, a held ticket is the one that runs. Without it the act writes a ticket of its own
 * (see `write ticket`, with the same `need`) and starts the run on it, in one act that takes the
 * time of both: one click, one unit of work.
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
  minutes: (world, args) => TUNING.minutes + (args.item === undefined ? writeTicket.minutes(world, args) : 0),
  apply: (world, args) => launch(world, args.item === undefined ? { ...args, item: makeTicket(world, args) } : args, TUNING.clarity),
};
