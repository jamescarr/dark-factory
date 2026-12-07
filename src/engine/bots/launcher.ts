import type { Bot } from '../bot';
import { dayOf, minuteOfDay } from '../clock';

const TUNING = {
  /** Days between launches; the first is one such span in. */
  every: 30,
};

/** Launches on the first minute of every `every` days once the run is that old. It ships nothing: the layout does. */
export const launcher: Bot = {
  name: 'launcher',
  start: () => world => {
    const day = dayOf(world.t);
    if (minuteOfDay(world.t) !== 0 || day === 0 || day % TUNING.every !== 0) return [];
    return [{ type: 'act', act: 'launch', args: {} }];
  },
};
