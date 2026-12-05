import type { Bot } from '../bot';

/** Writes tickets all day: whenever nothing waits behind the act in hand, it issues another. */
export const scribe: Bot = {
  name: 'scribe',
  start: () => world => (world.hand.queue.length === 0 ? [{ type: 'act', act: 'write ticket', args: {} }] : []),
};
