import type { Bot } from '../bot';
import { ships } from './ships';

/**
 * Builds a product users need: a cheap worker, a deploy and production; ships by hand, and wires
 * its loop once revenue covers the loop's rent. Then it adds what the run earns, as `ships.ts` says.
 */
export const shipsFit: Bot = {
  name: 'ships-fit',
  start: () => ships({ worker: 'worker cheap', loopFirst: false }),
};
