import type { Bot } from '../bot';
import type { Command } from '../input';
import { reported } from '../sight';
import { swapTarget, VERSION } from '../versions';

/**
 * Swaps each worker to a newer model version the minute one is out, and does nothing else. While an
 * eval suite is placed it looks at what each version measures first and swaps only to one that
 * measures better than the version the worker is on; with none it swaps to the newest, blind. A
 * worker whose version has stopped moves either way.
 */
export const swapper: Bot = {
  name: 'swapper',
  start: () => world => {
    const evals = reported(world).has('models');
    const swaps: Command[] = [];
    for (const [id, station] of world.stations) {
      const value = swapTarget(world, station, evals);
      if (value !== null) swaps.push({ type: 'set', id, setting: VERSION.name, value });
    }
    return swaps;
  },
};
