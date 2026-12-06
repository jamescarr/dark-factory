import type { Bot } from '../bot';
import { handwork, type Handwork } from '../handwork';

const HOW: Handwork = { ticket: {}, respond: false, ship: false, dispatch: false };

/**
 * Does every job by hand and nothing else, one act at a time and in this order: answer the oldest
 * question a worker has posted for it; merge a change it
 * has read and found clean; prompt a failed change again; prompt the oldest ticket on a worker
 * with a free place; read the oldest change it has not read; and, with nothing else to do, write
 * a ticket. It issues an act only while the day has hours left.
 */
export const hand: Bot = {
  name: 'hand',
  start: () => world => {
    const command = handwork(world, HOW);
    return command ? [command] : [];
  },
};
