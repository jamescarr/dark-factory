import type { Act } from '../act';
import { deployRefusal, startDeploy } from '../factory';
import { REASONS } from '../reasons';

const TUNING = { minutes: 15 };

/**
 * The player deploys by hand: every change waiting at the part `part` goes into one release.
 * It needs a part that deploys, with a free slot and a change waiting. It works whatever
 * the part's `fires` setting says.
 */
export const deploy: Act = {
  name: 'deploy',
  tuning: TUNING,
  refuses: (world, args) => (typeof args.part === 'number' ? deployRefusal(world, args.part) : REASONS.noPartNamed),
  blocked(world) {
    const deployers = [...world.stations.values()].filter(station => station.row.deploys);
    if (deployers.length === 0) return REASONS.noDeployPart;
    return deployers.every(station => station.work.length >= station.row.capacity) ? REASONS.deployPartBusy : REASONS.noMergedChange;
  },
  minutes: () => TUNING.minutes,
  apply: (world, args) => startDeploy(world, args.part as number, 'hand'),
};
