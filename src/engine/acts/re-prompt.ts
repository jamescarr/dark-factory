import type { Act } from '../act';
import { freeWorker, heldItem, launch } from '../held';

const TUNING = { minutes: 15, clarity: 1 };

/**
 * After a failure: the player gives a held change that was failed on its current attempt back to a
 * worker with a free place, and the change is rolled again. Like a prompt, it runs at full clarity.
 */
export const rePrompt: Act = {
  name: 're-prompt',
  tuning: TUNING,
  accepts(world, args) {
    const item = heldItem(world, args);
    const failed = item?.type === 'change' && !item.merged && item.report?.attempt === item.attempt;
    return failed === true && freeWorker(world, args, 'change') !== null;
  },
  minutes: () => TUNING.minutes,
  apply: (world, args) => launch(world, args, TUNING.clarity),
};
