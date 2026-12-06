import type { Bot } from '../bot';
import { CLOCK, dayOf, minuteOfDay } from '../clock';
import type { Command } from '../input';
import { seenReadings } from '../readings';
import { unusedFeatures } from '../systems/market';

const TUNING = {
  /** Days between looks at what nobody uses. */
  every: 30,
  /** Days analytics stays placed for a look: long enough for its first reading to be old enough to show. */
  look: 1,
};

/**
 * Sunsets what analytics shows nobody uses. Analytics bills a rent, so it is placed one day in
 * thirty, left for a day, and taken away again; while it reports a count of unused features above
 * nothing, one `sunset` for each of them is queued. It builds nothing: the layout ships the product.
 */
export const sunsetter: Bot = {
  name: 'sunsetter',
  start: () => {
    let placed: { readonly id: number; readonly t: number } | null = null;
    return world => {
      const day = dayOf(world.t);
      if (placed === null) {
        if (minuteOfDay(world.t) !== 0 || day % TUNING.every !== 0) return [];
        const id = world.nextPartId;
        placed = { id, t: world.t };
        return [{ type: 'place', kind: 'analytics', x: 0, y: 320 }];
      }
      if (world.t - placed.t >= TUNING.look * CLOCK.minutesPerDay) {
        const { id } = placed;
        placed = null;
        return world.parts.has(id) ? [{ type: 'remove', id }] : [];
      }
      const count = seenReadings(world).find(reading => reading.key === 'features unused')?.value;
      if (typeof count !== 'number' || count <= 0) return [];
      const queued = new Set([...(world.hand.current ? [world.hand.current] : []), ...world.hand.queue].filter(job => job.act === 'sunset').map(job => job.args.feature));
      const commands: Command[] = [];
      for (const feature of unusedFeatures(world)) if (!queued.has(feature)) commands.push({ type: 'act', act: 'sunset', args: { feature } });
      return commands;
    };
  },
};
