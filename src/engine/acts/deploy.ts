import type { Act } from '../act';
import { canDeploy, startDeploy } from '../factory';

const TUNING = { minutes: 15 };

/**
 * The player deploys by hand: every merged change waiting at the part `part` goes into one release.
 * It needs a part that deploys, with a free slot and a merged change waiting. It works whatever
 * the part's `fires` setting says.
 */
export const deploy: Act = {
  name: 'deploy',
  tuning: TUNING,
  accepts: (world, args) => typeof args.part === 'number' && canDeploy(world, args.part),
  minutes: () => TUNING.minutes,
  apply: (world, args) => startDeploy(world, args.part as number, 'hand'),
};
