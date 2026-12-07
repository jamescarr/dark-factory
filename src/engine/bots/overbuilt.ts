import type { Bot } from '../bot';
import type { Command } from '../input';
import { unlocked } from '../milestone';

const TUNING = {
  /** Parts in a row of its grid, and the distance between one part and the next. */
  columns: 7,
  pitch: 240,
};

/**
 * Buys the whole shelf: at the first minute it places one of every part it may, in the order of the
 * catalog, on a grid; it wires nothing and does no act, ever. It pays the rent of all of them.
 */
export const overbuilt: Bot = {
  name: 'overbuilt',
  start: () => {
    let bought = false;
    return world => {
      if (bought) return [];
      bought = true;
      const out: Command[] = [];
      for (const row of world.rules.parts.values()) {
        if (row.scripted || !unlocked(world, row.kind)) continue;
        const at = out.length;
        out.push({ type: 'place', kind: row.kind, x: (at % TUNING.columns) * TUNING.pitch, y: Math.floor(at / TUNING.columns) * TUNING.pitch });
      }
      return out;
    };
  },
};
