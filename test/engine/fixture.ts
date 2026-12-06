/** A small rules set for kernel tests: one part row, two drawing systems, one act. Numbers only. */
import type { Act } from '../../src/engine/act';
import { CLOCK, dayOf } from '../../src/engine/clock';
import { draw, drawKey } from '../../src/engine/draw';
import { released } from '../../src/engine/hand';
import { partRow, type PartRow } from '../../src/engine/part';
import { cost, revenue } from '../../src/engine/money';
import { REASONS } from '../../src/engine/reasons';
import { makeRules } from '../../src/engine/rules';
import type { AnySystem, System } from '../../src/engine/system';

export const box: PartRow = partRow({ kind: 'box', role: 'worker' });

const NOISE = drawKey('fixture.noise');
const WIND = drawKey('fixture.wind');

/** Every 60 minutes draws by name and minute and, half the time, emits a cost. */
export function noise(tuning: Record<string, number> = { every: 60 }): System<{ bills: number }> {
  return {
    name: 'noise',
    tuning,
    init: () => ({ bills: 0 }),
    tick(world, state) {
      if (world.t % tuning.every! !== 0) return;
      const d = draw(world.seed, NOISE, world.t);
      if (d < 0.5) {
        state.bills += 1;
        cost(world, 'cloud', 1 + Math.floor(d * 10), 'noise');
      }
    },
    readings: (_world, state) => [{ key: 'bills', value: state.bills }],
  };
}

/** Draws on every minute under its own name; it never emits, it only costs. */
export const wind: System = {
  name: 'wind',
  init: () => null,
  tick(world) {
    if (draw(world.seed, WIND, world.t) < 0.01) cost(world, 'cloud', 2, 'wind');
  },
};

/** Sells for `amount`, when `amount` is above zero. */
export const sell: Act = {
  name: 'sell',
  refuses: (_world, args) => (typeof args.amount === 'number' && args.amount > 0 ? null : REASONS.notGivenWhatItNeeds),
  minutes: () => 1,
  apply: (world, args) => revenue(world, args.amount as number, 'sell'),
};

export function fixtureRules(systems: readonly AnySystem[] = [noise()]) {
  return makeRules({ parts: [box], systems, acts: [sell] });
}

/** Puts a release live at minute 600 of each day in `days`, or of every day when `days` is null. It touches nothing else. */
export function shipper(days: ReadonlySet<number> | null = null): System {
  return {
    name: 'shipper',
    init: () => null,
    tick(world) {
      if (world.t % CLOCK.minutesPerDay === 600 && (days === null || days.has(dayOf(world.t)))) released(world);
    },
  };
}
