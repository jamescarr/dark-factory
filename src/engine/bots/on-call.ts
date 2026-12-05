import type { Bot } from '../bot';

/** Responds to the oldest open incident that is past detect, and does nothing else. */
export const onCall: Bot = {
  name: 'on-call',
  start: () => world => {
    const { hand, production } = world;
    if (hand.queue.length > 0 || hand.current !== null) return [];
    for (const incident of production.incidents.values()) {
      if (incident.stage > 0) return [{ type: 'act', act: 'respond', args: { incident: incident.id } }];
    }
    return [];
  },
};
