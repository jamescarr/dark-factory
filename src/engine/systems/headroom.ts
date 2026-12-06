/**
 * Autoscaling. Each minute a part whose row `autoscales` sends 1 or 0 down its signal output (see
 * `autoscale` in `signal.ts`), after the flow system's taps have read, so a spike that lands this
 * minute is met this minute. A part that serves and lists a scale-up, while its `scale` input reads
 * 1 or more, is scaled up: its headroom is multiplied (see `headroom` in `effect.ts`) and each
 * minute of it adds a 1440th of the row's `perDay` to a bill. The bill goes to `cloud` at the start
 * of each day for the day before, the way rent does.
 *
 * It changes the world only by emitting `signal` and `cost` events.
 *
 * Placeholder numbers live in the part rows.
 */
import { CLOCK, minuteOfDay } from '../clock';
import { sendSignal } from '../factory';
import { cost } from '../money';
import { autoscale, scaling } from '../signal';
import type { System } from '../system';

interface Headroom {
  /** The last minute each autoscaler's input was at its level, by part id; a part not here has not been. */
  readonly passed: Map<number, number>;
  /** Minutes a part that serves was scaled up, summed over parts. */
  minutes: number;
  /** Dollars owed for scaling up, not yet billed. */
  owed: number;
}

export const headroom: System<Headroom> = {
  name: 'headroom',
  init: () => ({ passed: new Map(), minutes: 0, owed: 0 }),
  tick(world, state) {
    if (minuteOfDay(world.t) === 0 && state.owed > 0) {
      cost(world, 'cloud', state.owed, 'autoscaling');
      state.owed = 0;
    }
    for (const [id, station] of world.stations) {
      const { row } = station;
      if (row.autoscales) {
        const next = autoscale(station, world.t, state.passed.get(id) ?? -Infinity);
        state.passed.set(id, next.passed);
        for (const port of row.ports) if (port.dir === 'out') sendSignal(world, id, port.name, next.send);
      }
    }
    for (const station of world.stations.values()) {
      const { scaleUp } = station.row;
      if (scaleUp === null || !scaling(station)) continue;
      state.minutes += 1;
      state.owed += scaleUp.perDay / CLOCK.minutesPerDay;
    }
  },
  readings: (_world, state) => [{ key: 'minutes scaled up', value: state.minutes }],
};
