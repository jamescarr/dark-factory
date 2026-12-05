/**
 * The readings interface: the one place the UI and the reports get numbers from. Until sensors
 * exist it returns every number; fog narrows it later without a change to its callers.
 */
import { dayOf, minuteOfDay, monthOf } from './clock';
import { handReadings } from './hand';
import type { World } from './world';

export interface Reading {
  readonly key: string;
  readonly value: number | string;
}

export function readings(world: World): Reading[] {
  const out: Reading[] = [
    { key: 'day', value: dayOf(world.t) },
    { key: 'minute', value: minuteOfDay(world.t) },
    { key: 'month', value: monthOf(world.t) },
    { key: 'cost', value: world.money.cost },
    { key: 'revenue', value: world.money.revenue },
    { key: 'ended', value: world.ended ?? 'no' },
  ];
  out.push(...handReadings(world));
  world.rules.systems.forEach((system, i) => {
    const own = system.readings?.(world, world.state[i]);
    if (own) out.push(...own);
  });
  return out;
}

/** One placed part's settings as readings, in its row's order. Empty when no such part is placed. */
export function partReadings(world: World, id: number): Reading[] {
  const station = world.stations.get(id);
  if (!station) return [];
  return station.row.settings.map(s => ({ key: s.name, value: station.settings[s.name]! }));
}

/** Each work output port of a placed part and the rule it picks a wire by, in port order. Signal outputs have no rule. */
export function ruleReadings(world: World, id: number): Reading[] {
  const station = world.stations.get(id);
  if (!station) return [];
  const out: Reading[] = [];
  for (const port of station.row.ports) {
    const outlet = port.dir === 'out' && port.carries !== 'signal' ? station.outlets.get(port.name) : undefined;
    if (outlet) out.push({ key: port.name, value: outlet.rule });
  }
  return out;
}

/** What a wire takes when its output picks by condition: `fact`, `test` and `value`. Empty when it takes every item or no such wire exists. */
export function conditionReadings(world: World, wire: number): Reading[] {
  const condition = world.wires.get(wire)?.condition;
  if (!condition) return [];
  return [
    { key: 'fact', value: condition.fact },
    { key: 'test', value: condition.test },
    { key: 'value', value: condition.value },
  ];
}
