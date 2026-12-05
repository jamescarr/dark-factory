/**
 * The readings interface: the one place the UI and the reports get numbers from. Until sensors
 * exist it returns every number; fog narrows it later without a change to its callers.
 */
import { dayOf, minuteOfDay, monthOf } from './clock';
import { handReadings } from './hand';
import type { ActArgs } from './input';
import type { ItemType } from './item';
import { STAGES } from './production';
import { TANK, TANKS } from './tank';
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
  const tank = itemTankReading(world, id);
  if (tank) out.push({ key: 'tank', value: tank.level }, { key: 'tank size', value: tank.size });
  return out;
}

/** Tokens in a tank, and what it holds when full. */
export interface TankReading {
  readonly level: number;
  readonly size: number;
}

/** A placed part's tank against the `tank` setting that sizes it. Null when no such part is placed or its row holds no tank. */
export function partTankReading(world: World, id: number): TankReading | null {
  const size = world.stations.get(id)?.settings[TANK.name];
  return size === undefined ? null : { level: world.tanks.parts.get(id) ?? 0, size };
}

/**
 * An item's tank, against what the parts that filled it poured in: the `tank` setting of each part
 * that has one, `TANKS.item` for each that drew from the root. Null until a part has filled it, and
 * for an item that is gone. The size never reads below the level.
 */
export function itemTankReading(world: World, id: number): TankReading | null {
  const tank = world.tanks.items.get(id);
  if (!tank || tank.fills.size === 0 || !world.items.has(id)) return null;
  let size = 0;
  for (const part of tank.fills) {
    const station = world.stations.get(part);
    if (station) size += station.settings[TANK.name] ?? TANKS.item;
  }
  return { level: tank.level, size: Math.max(size, tank.level) };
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

/** An act in the hand: the one being worked, with the minutes it still needs, or one queued behind it. */
export interface ActReading {
  readonly id: number;
  readonly act: string;
  /** Working minutes left on the act in hand; null for an act still waiting its turn. */
  readonly left: number | null;
}

/** The act in hand first, then the acts queued behind it, oldest first. */
export function actReadings(world: World): ActReading[] {
  const { hand } = world;
  const out: ActReading[] = [];
  if (hand.current) out.push({ id: hand.current.id, act: hand.current.act, left: hand.current.left });
  for (const job of hand.queue) out.push({ id: job.id, act: job.act, left: null });
  return out;
}

/** What waits for a hand: a thing the player holds, or an incident that waits for a response. */
export type Waiting = ItemType | 'incident';

/**
 * Things of one kind in one state that wait for the player in one place. `desk` is the player's own
 * desk, `held` an output nothing is wired to, `production` the running product. `arg` is the name of
 * the act argument that takes one of `ids`. `state` is what the player knows of the thing: for a
 * change `unread`, `read`, `failed` or `merged`; for an incident the stage it waits in; empty for
 * the rest. Never a hidden quality, how hard the work is, the need it answers or a report's fields.
 */
export interface WaitingReading {
  readonly what: Waiting;
  readonly arg: 'item' | 'incident';
  readonly place: 'desk' | 'held' | 'production';
  /** The part an output belongs to; 0 on the desk and in production. */
  readonly part: number;
  readonly port: string;
  readonly state: string;
  /** Oldest first. */
  readonly ids: readonly number[];
}

function changeState(world: World, id: number, change: { readonly attempt: number; readonly merged: boolean; readonly report: { readonly attempt: number } | null }): string {
  if (change.merged) return 'merged';
  if (change.report?.attempt === change.attempt) return 'failed';
  return world.hand.read.get(id) === change.attempt ? 'read' : 'unread';
}

/** Splits one line of held items into rows by kind and state, in the order each first appears. */
function rows(world: World, ids: readonly number[], place: 'desk' | 'held', part: number, port: string): WaitingReading[] {
  const out: { reading: WaitingReading; ids: number[] }[] = [];
  for (const id of ids) {
    const item = world.items.get(id);
    if (!item) continue;
    const state = item.type === 'change' ? changeState(world, id, item) : '';
    let row = out.find(r => r.reading.what === item.type && r.reading.state === state);
    if (!row) {
      const list: number[] = [];
      row = { reading: { what: item.type, arg: 'item', place, part, port, state, ids: list }, ids: list };
      out.push(row);
    }
    row.ids.push(id);
  }
  return out.map(r => r.reading);
}

/**
 * Everything that waits for a hand, and where: the desk, then each output nothing is wired to, in
 * placement and port order, then the incidents that are past detection and wait for a response from the player: one a part is working is not listed.
 */
export function waitingReadings(world: World): WaitingReading[] {
  const out = rows(world, world.hand.desk, 'desk', 0, '');
  for (const [part, station] of world.stations) {
    for (const port of station.row.ports) {
      const outlet = port.dir === 'out' ? station.outlets.get(port.name) : undefined;
      if (outlet && outlet.wires.length === 0 && outlet.items.length > 0) out.push(...rows(world, outlet.items, 'held', part, port.name));
    }
  }
  for (let stage = 1; stage < STAGES.length; stage++) {
    const ids = [...world.production.incidents.values()].filter(i => i.stage === stage && i.responder === null).map(i => i.id);
    if (ids.length > 0) out.push({ what: 'incident', arg: 'incident', place: 'production', part: 0, port: '', state: STAGES[stage]!, ids });
  }
  return out;
}

/** An act the player could issue now, with the arguments it would take and the working minutes it needs. */
export interface OfferReading {
  readonly act: string;
  readonly args: ActArgs;
  readonly minutes: number;
}

/**
 * For each act, the first way it could be issued now, or nothing when there is none. The ways are
 * tried in this order: no arguments; a part; then, for each of `waiting` in order, its first thing
 * that no act of the same name already in the hand names, alone, with a part, and with a part's
 * input port. `part` is the part the player has chosen: it is tried first, and only with it is a
 * port tried. One offer per act, in the order of the act registry. Nothing is offered once the run
 * has ended.
 */
export function offerReadings(world: World, waiting: readonly WaitingReading[], part: number | null): OfferReading[] {
  if (world.ended !== null) return [];
  const parts = [...world.stations.keys()];
  if (part !== null && world.stations.has(part)) parts.splice(0, parts.length, part, ...parts.filter(p => p !== part));
  const chosen = part === null ? undefined : world.stations.get(part);
  const jobs = [...(world.hand.current ? [world.hand.current] : []), ...world.hand.queue];
  const out: OfferReading[] = [];
  for (const act of world.rules.acts.values()) {
    const tries: ActArgs[] = [{}, ...parts.map(p => ({ part: p }))];
    for (const row of waiting) {
      const named = new Set(jobs.filter(j => j.act === act.name).map(j => j.args[row.arg]));
      const id = row.ids.find(i => !named.has(i));
      if (id === undefined) continue;
      tries.push({ [row.arg]: id }, ...parts.map(p => ({ [row.arg]: id, part: p })));
      if (chosen && part !== null) {
        for (const port of chosen.row.ports) if (port.dir === 'in') tries.push({ [row.arg]: id, part, port: port.name });
      }
    }
    const args = tries.find(t => act.accepts(world, t));
    if (args) out.push({ act: act.name, args, minutes: act.minutes(world, args) });
  }
  return out;
}
