/**
 * Chaos. At the start of the quiet hour each night, while a part whose row `provokes` is placed,
 * every latent defect that went live before today is dealt a draw keyed by its change, its field and
 * the day; under the part's `rate` it fires and opens an incident, as any firing does (see `open`).
 * Two such parts fire at the higher of their rates, not twice. A defect that went live today is
 * first dealt tomorrow, as `incidents.ts` deals it.
 *
 * It changes the world only by emitting `incident` events.
 */
import { RATE } from '../chaos';
import { dayOf, minuteOfDay } from '../clock';
import { draw, drawKey } from '../draw';
import { QUIET_HOUR, open } from '../incident';
import { QUALITY } from '../item';
import type { System } from '../system';
import type { World } from '../world';

const FIRES = drawKey('chaos.fires');

/** The rate of the part that provokes hardest, or null with none placed. */
function rateOf(world: World): number | null {
  let rate: number | null = null;
  for (const station of world.stations.values()) {
    if (station.row.provokes) rate = Math.max(rate ?? 0, station.settings[RATE.name] ?? RATE.value);
  }
  return rate;
}

interface Fired {
  /** Defects fired on purpose, in all. */
  count: number;
}

export const chaos: System<Fired> = {
  name: 'chaos',
  init: () => ({ count: 0 }),
  tick(world, state) {
    if (minuteOfDay(world.t) !== QUIET_HOUR * 60) return;
    const rate = rateOf(world);
    if (rate === null) return;
    const day = dayOf(world.t);
    // `open` takes a defect out of the latent set, so deal from a copy.
    for (const defect of [...world.production.latent.values()]) {
      if (defect.day >= day) continue;
      if (draw(world.seed, FIRES, defect.change, QUALITY.indexOf(defect.field), day) >= rate) continue;
      open(world, defect, 'chaos');
      state.count += 1;
    }
  },
  readings: (_world, state) => [{ key: 'fired by chaos', value: state.count }],
};
