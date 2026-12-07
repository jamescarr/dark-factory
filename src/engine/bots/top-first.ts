import type { Bot } from '../bot';
import { ships } from './ships';

/** Opens as `ships-fit` does with the top worker in place of the cheap one, and plays as it does with that worker. */
export const topFirst: Bot = {
  name: 'top-first',
  start: () => ships({ worker: 'worker top', loopFirst: false }),
};
