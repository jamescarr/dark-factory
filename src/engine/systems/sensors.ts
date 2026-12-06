/**
 * What sensors do to a run: they sample and they bill, and nothing else. On a fixed step the system
 * writes down the truth of every number in each group a placed sensor reports; `seenReadings` later
 * shows the newest sample that is at least the sensor's lag old, with the sensor's noise on it. A
 * group nobody reports keeps no samples, so a sensor placed now never sees the past. Each day
 * every placed sensor bills `perUser` dollars for each 1,000 users the factory serves, and `perGate`
 * dollars for each gate with a lens placed, a thirtieth of the month's, to the `cloud` and the
 * `ci` account.
 * Sampling only reads; no draw is made here.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK, minuteOfDay } from '../clock';
import { trafficOf } from '../incident';
import { cost } from '../money';
import { readings } from '../readings';
import { sensing, sightOf, type Group, type Sample, type SensorState } from '../sight';
import type { System } from '../system';

export const SENSORS = {
  /** Game minutes between samples. */
  step: 30,
};

export function sensorsOf(tuning: typeof SENSORS = SENSORS): System<SensorState> {
  if (!(Number.isInteger(tuning.step) && tuning.step >= 1)) throw new Error('sensors: step is a whole number of minutes of at least 1');
  return {
    name: 'sensors',
    tuning,
    init: () => ({ samples: new Map(), billed: 0 }),
    tick(world, state) {
      if (minuteOfDay(world.t) === 0) {
        const users = trafficOf(world);
        let gates = 0;
        for (const station of world.stations.values()) if (station.row.role === 'gate' && station.row.lens !== null) gates += 1;
        for (const station of world.stations.values()) {
          if (world.ended !== null) return;
          if (station.row.perUser > 0 && users > 0) {
            const amount = (station.row.perUser * users) / 1000 / CLOCK.daysPerMonth;
            cost(world, 'cloud', amount, 'sensors');
            state.billed += amount;
          }
          if (station.row.perGate > 0 && gates > 0) {
            const amount = (station.row.perGate * gates) / CLOCK.daysPerMonth;
            cost(world, 'ci', amount, 'sensors');
            state.billed += amount;
          }
        }
      }
      if (world.t % tuning.step !== 0) return;
      const groups = sensing(world);
      for (const group of state.samples.keys()) if (!groups.has(group)) state.samples.delete(group);
      if (groups.size === 0) return;
      const values = new Map<Group, Map<string, number>>();
      for (const group of groups.keys()) values.set(group, new Map());
      for (const { key, value } of readings(world)) {
        const sight = sightOf(key);
        if (typeof value === 'number' && sight !== 'always' && sight !== 'never') values.get(sight)?.set(key, value);
      }
      let longest = 0;
      for (const row of world.rules.parts.values()) longest = Math.max(longest, row.lag);
      const oldest = world.t - longest - 2 * tuning.step;
      for (const [group, truth] of values) {
        const kept = (state.samples.get(group) ?? []).filter((sample: Sample) => sample.t > oldest);
        kept.push({ t: world.t, values: truth });
        state.samples.set(group, kept);
      }
    },
    readings: (_world, state) => [{ key: 'sensor cost', value: state.billed }],
  };
}

export const sensors = sensorsOf(SENSORS);
