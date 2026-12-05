import type { Act } from '../act';
import { freeWorker, heldItem, launch } from '../held';

const TUNING = { minutes: 20, clarity: 1 };

/**
 * The player picks a held ticket and a worker with a free place and starts a run. The prompt
 * carries the player's intent whole, so the run gets full spec clarity.
 */
export const prompt: Act = {
  name: 'prompt',
  tuning: TUNING,
  accepts: (world, args) => heldItem(world, args)?.type === 'ticket' && freeWorker(world, args, 'ticket') !== null,
  minutes: () => TUNING.minutes,
  apply: (world, args) => launch(world, args, TUNING.clarity),
};
