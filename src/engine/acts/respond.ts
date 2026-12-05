import type { Act } from '../act';
import { advance, stageMinutes } from '../incident';
import type { ActArgs } from '../input';
import type { World } from '../world';

const open = (world: World, args: ActArgs) => (typeof args.incident === 'number' ? world.production.incidents.get(args.incident) : undefined);

/**
 * The player works one stage of an incident: diagnose, mitigate, fix or learn, whichever it is in
 * now, and it goes on to the next; the last closes it. The time is that stage's, as the parts on
 * the board cut it. It cannot start before the incident is detected, which ends by itself, nor while a part is working the stage.
 */
export const respond: Act = {
  name: 'respond',
  accepts: (world, args) => {
    const incident = open(world, args);
    return incident !== undefined && incident.stage > 0 && incident.responder === null;
  },
  minutes: (world, args) => stageMinutes(world, open(world, args)!),
  apply: (world, args) => advance(world, args.incident as number, 'hand'),
};
