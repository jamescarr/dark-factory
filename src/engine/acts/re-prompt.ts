import type { Act } from '../act';
import { held, heldItem, heldRefusal, launch, noWorkerReason, workerRefusal } from '../held';
import type { Item } from '../item';
import { REASONS } from '../reasons';

const TUNING = { minutes: 15, clarity: 1 };

/** A change the player may give back: not merged, and failed on its current attempt. */
const failed = (item: Item | undefined): boolean => item?.type === 'change' && !item.merged && item.report?.attempt === item.attempt;

/**
 * After a failure: the player gives a held change that was failed on its current attempt back to a
 * worker with a free place, and the change is rolled again. Like a prompt, it runs at full clarity.
 */
export const rePrompt: Act = {
  name: 're-prompt',
  tuning: TUNING,
  refuses(world, args) {
    const why = heldRefusal(world, args);
    if (why !== null) return why;
    const item = heldItem(world, args)!;
    if (item.type !== 'change') return REASONS.notAChange;
    if (item.merged) return REASONS.changeMerged;
    return failed(item) ? workerRefusal(world, args, 'change') : REASONS.changeNotFailed;
  },
  blocked(world) {
    for (const id of held(world)) if (failed(world.items.get(id))) return noWorkerReason(world, 'change');
    return REASONS.noChangeFailed;
  },
  minutes: () => TUNING.minutes,
  apply: (world, args) => launch(world, args, TUNING.clarity),
};
