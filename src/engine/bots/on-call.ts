import type { Bot } from '../bot';
import type { Command } from '../input';
import type { World } from '../world';

/** The oldest incident that has been detected and that no part is working, and so can be responded to. */
function detected(world: World): number | null {
  for (const incident of world.production.incidents.values()) if (incident.stage > 0 && incident.responder === null) return incident.id;
  return null;
}

/**
 * Responds to incidents and does nothing else: whenever the hand is free, one respond for the oldest
 * detected incident, until it closes.
 */
export const onCall: Bot = {
  name: 'on-call',
  start: () => world => {
    const { hand } = world;
    if (hand.queue.length > 0 || hand.current !== null) return [];
    const incident = detected(world);
    const respond: Command[] = incident === null ? [] : [{ type: 'act', act: 'respond', args: { incident } }];
    return respond;
  },
};
