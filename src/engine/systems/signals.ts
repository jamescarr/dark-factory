/**
 * Controllers that compare. Each minute a part whose row `compares` sends 1 or 0 down its signal
 * output by what its input reads now (see `compare` in `signal.ts`). It runs after every system
 * that puts a number on a signal wire, so a number that changes this minute reaches a part it holds
 * by the next. It changes the world only by emitting `signal` events.
 */
import { sendSignal } from '../factory';
import { compare } from '../signal';
import type { System } from '../system';

export const signals: System<null> = {
  name: 'signals',
  init: () => null,
  tick(world) {
    for (const [id, station] of world.stations) {
      if (!station.row.compares) continue;
      const level = compare(station);
      for (const port of station.row.ports) if (port.dir === 'out') sendSignal(world, id, port.name, level);
    }
  },
};
