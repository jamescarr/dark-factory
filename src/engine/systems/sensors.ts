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
 * A sensor's signal output named for a reading it reports (see `signalReading`) carries what the
 * sensor says of that reading, as `seenReadings` would show it for that sensor alone: the newest
 * sample at least the row's `lag` old, with the row's `noise` on it, never the truth. Each minute
 * the system puts that number on the wires that leave the port, so a controller it feeds acts late by
 * the lag. `first over the level` is the first minute a sensor sampled a number that, as it says it,
 * passes the test of a part that compares and that its wire leads into. It is hidden: the player
 * learns of it a lag later, when the controller acts. The system runs before `signals`, so a
 * controller hears a number the minute it is sent.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK, minuteOfDay, stamp } from '../clock';
import { sendSignal } from '../factory';
import { trafficOf } from '../incident';
import { cost } from '../money';
import { readings, said, sensed } from '../readings';
import { passes } from '../signal';
import { sensing, sightOf, signalReading, type Group, type Sample, type SensorState } from '../sight';
import type { System } from '../system';
import type { World } from '../world';

export const SENSORS = {
  /** Game minutes between samples. */
  step: 30,
};

/** Writes down the truth of every number in each group a placed sensor reports, and forgets what no sensor reports now. */
function sample(world: World, state: SensorState, tuning: typeof SENSORS): void {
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
    const kept = (state.samples.get(group) ?? []).filter((kept: Sample) => kept.t > oldest);
    kept.push({ t: world.t, values: truth });
    state.samples.set(group, kept);
  }
}

/**
 * Puts what each sensor says of its reading ports on the wires that leave them. With `fresh` set a
 * sample was just taken: if its number, as the sensor says it, passes the test of a part that
 * compares and that a wire from the port leads into, that is the first minute over the level.
 */
function forward(world: World, state: SensorState, fresh: boolean): void {
  for (const [id, station] of world.stations) {
    const { row } = station;
    if (row.reports.length === 0) continue;
    for (const port of row.ports) {
      if (port.dir !== 'out' || port.carries !== 'signal') continue;
      const wires = station.outlets.get(port.name)?.wires ?? [];
      const group = wires.length > 0 ? signalReading(row, port.name) : null;
      if (group === null) continue;
      const samples = state.samples.get(group);
      const newest = samples?.[samples.length - 1];
      const truth = newest?.values.get(port.name);
      if (fresh && state.firstOver === null && newest && truth !== undefined) {
        const says = said(world, port.name, truth, newest.t, row.noise);
        for (const wire of wires) {
          const target = world.stations.get(wire.to)!;
          if (target.row.compares && passes(target, says)) state.firstOver = newest.t;
        }
      }
      const heard = sensed(world, samples, port.name, row.lag, row.noise);
      if (heard) sendSignal(world, id, port.name, heard.value);
    }
  }
}

export function sensorsOf(tuning: typeof SENSORS = SENSORS): System<SensorState> {
  if (!(Number.isInteger(tuning.step) && tuning.step >= 1)) throw new Error('sensors: step is a whole number of minutes of at least 1');
  return {
    name: 'sensors',
    tuning,
    init: () => ({ samples: new Map(), billed: 0, firstOver: null }),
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
      const fresh = world.t % tuning.step === 0;
      if (fresh) sample(world, state, tuning);
      forward(world, state, fresh);
    },
    readings: (_world, state) => [
      { key: 'sensor cost', value: state.billed },
      { key: 'first over the level', value: state.firstOver === null ? 'never' : stamp(state.firstOver) },
    ],
  };
}

export const sensors = sensorsOf(SENSORS);
