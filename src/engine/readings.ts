/**
 * The readings interface: the one place the UI and the reports get numbers from. Until sensors
 * exist it returns every number; fog narrows it later without a change to its callers.
 */
import { dayOf, minuteOfDay, monthOf } from './clock';
import { handReadings } from './hand';
import type { ItemType } from './item';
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

/** Where an item is on the board. A `held` item waits at an output nothing is wired to; a `leaving` one waits at an output that has a wire. */
export type Place = 'queued' | 'in work' | 'leaving' | 'held';

export interface LineItem {
  readonly id: number;
  readonly type: ItemType;
}

/** One line of items: a queue at an input, the work in a part, or the items at an output. */
export interface LineReading {
  readonly part: number;
  /** The port the line belongs to; empty for work. */
  readonly port: string;
  readonly place: Place;
  /** Items in the line, all of them. */
  readonly count: number;
  /** What the line holds at most: a queue's size or a part's capacity; 0 at an output, which never fills. */
  readonly size: number;
  /** The oldest `limit` of them. */
  readonly items: readonly LineItem[];
}

function firstOf(world: World, ids: readonly number[], limit: number): LineItem[] {
  return ids.slice(0, limit).map(id => ({ id, type: world.items.get(id)!.type }));
}

/**
 * Every line that holds an item, as the board draws it: parts in the order they were placed; in
 * each, its queues, then its work, then its outputs, ports in row order. Each line names its
 * oldest `limit` items.
 */
export function lineReadings(world: World, limit: number): LineReading[] {
  const out: LineReading[] = [];
  for (const [part, station] of world.stations) {
    for (const port of station.row.ports) {
      const queue = port.dir === 'in' ? station.queues.get(port.name) : undefined;
      if (queue && queue.items.length > 0) {
        out.push({ part, port: port.name, place: 'queued', count: queue.items.length, size: queue.size, items: firstOf(world, queue.items, limit) });
      }
    }
    if (station.work.length > 0) {
      const ids = station.work.map(w => w.item);
      out.push({ part, port: '', place: 'in work', count: ids.length, size: station.row.capacity, items: firstOf(world, ids, limit) });
    }
    for (const port of station.row.ports) {
      const outlet = port.dir === 'out' ? station.outlets.get(port.name) : undefined;
      if (outlet && outlet.items.length > 0) {
        const place = outlet.wires.length > 0 ? 'leaving' : 'held';
        out.push({ part, port: port.name, place, count: outlet.items.length, size: 0, items: firstOf(world, outlet.items, limit) });
      }
    }
  }
  return out;
}

/**
 * What a player may know of an item on the board: what it is, its number, where it is and which
 * attempt it is on. Never a change's quality fields, how hard the work is, or the need it answers.
 * Empty when the item is not on the board.
 */
export function itemReadings(world: World, id: number): Reading[] {
  const item = world.items.get(id);
  if (!item) return [];
  const line = lineReadings(world, Infinity).find(l => l.items.some(i => i.id === id));
  if (!line) return [];
  const out: Reading[] = [
    { key: 'type', value: item.type },
    { key: 'number', value: id },
    { key: 'place', value: line.place },
    { key: 'part', value: line.part },
    { key: 'port', value: line.port },
  ];
  if (line.place === 'in work') {
    const entry = world.stations.get(line.part)!.work.find(w => w.item === id)!;
    out.push({ key: 'minutes left', value: Math.max(0, entry.until - world.t) });
  }
  if (item.type === 'change') out.push({ key: 'attempt', value: item.attempt }, { key: 'merged', value: item.merged ? 'yes' : 'no' });
  if (item.type === 'release') out.push({ key: 'changes', value: item.changes.length });
  return out;
}

/** An item that went down a wire into a queue. */
export interface Arrival {
  readonly item: number;
  readonly type: ItemType;
  readonly wire: number;
  /** The minute it arrived. */
  readonly t: number;
}

/** Every arrival from minute `since` on, oldest first, for the items still on the board. */
export function arrivalReadings(world: World, since: number): Arrival[] {
  const events = world.log.events;
  const out: Arrival[] = [];
  for (let i = events.length - 1; i >= 0 && events[i]!.t >= since; i--) {
    const event = events[i]!;
    switch (event.kind) {
      case 'item': {
        const { data } = event;
        const item = data.op === 'queued' && typeof data.wire === 'number' ? world.items.get(data.id as number) : undefined;
        if (item) out.push({ item: item.id, type: item.type, wire: data.wire as number, t: event.t });
      }
    }
  }
  return out.reverse();
}
