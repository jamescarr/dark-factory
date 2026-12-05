/**
 * The factory on the board: stations (placed parts at work), the wires between their ports, and
 * the items in queues, in work and at outputs. Everything here changes the world only by emitting
 * events. Behavior comes from each station's row; nothing here knows a part's kind.
 */
import type { NewItem } from './item';
import { newChange, QUALITY } from './item';
import { cost } from './money';
import { fits, type PartRow } from './part';
import { EFFORT, terms } from './roll';
import { emit, type World } from './world';

/** Joins an output port to an input port that carries the same thing. */
export interface Wire {
  readonly id: number;
  readonly from: number;
  readonly fromPort: string;
  readonly to: number;
  readonly toPort: string;
}

export interface Queue {
  /** Oldest first. */
  readonly items: number[];
  readonly size: number;
}

/** An output port: items waiting to leave, and the wires that take them. With no wire, the player holds them. */
export interface Outlet {
  readonly items: number[];
  /** In the order they were drawn: the order `first free` tries them. */
  readonly wires: Wire[];
}

export interface Station {
  readonly row: PartRow;
  readonly settings: Record<string, number>;
  readonly queues: Map<string, Queue>;
  readonly work: { readonly item: number; readonly until: number; readonly effort: number; readonly clarity: number }[];
  readonly outlets: Map<string, Outlet>;
  /** Items a scripted part has made so far, and the minute it made the last one. */
  made: number;
  last: number;
}

export function newStation(row: PartRow, t: number): Station {
  const queues = new Map<string, Queue>();
  const outlets = new Map<string, Outlet>();
  for (const port of row.ports) {
    if (port.dir === 'in') queues.set(port.name, { items: [], size: port.queue });
    else outlets.set(port.name, { items: [], wires: [] });
  }
  return {
    row,
    settings: Object.fromEntries(row.settings.map(s => [s.name, s.value])),
    queues,
    work: [],
    outlets,
    made: 0,
    last: t,
  };
}

/** A wire from an output port to an input port of the same type. The only wiring rule. */
export function addWire(world: World, from: number, fromPort: string, to: number, toPort: string): boolean {
  const source = world.stations.get(from)?.row.ports.find(p => p.dir === 'out' && p.name === fromPort);
  const target = world.stations.get(to)?.row.ports.find(p => p.dir === 'in' && p.name === toPort);
  if (!source || !target || source.carries !== target.carries) return false;
  const outlet = world.stations.get(from)!.outlets.get(fromPort)!;
  if (outlet.wires.some(w => w.to === to && w.toPort === toPort)) return false;
  const wire: Wire = { id: world.nextWireId++, from, fromPort, to, toPort };
  world.wires.set(wire.id, wire);
  outlet.wires.push(wire);
  emit(world, 'edit', { op: 'wire', id: wire.id, from, fromPort, to, toPort });
  return true;
}

function detach(world: World, wire: Wire): void {
  world.wires.delete(wire.id);
  const outlet = world.stations.get(wire.from)?.outlets.get(wire.fromPort);
  if (outlet) outlet.wires.splice(outlet.wires.indexOf(wire), 1);
}

export function removeWire(world: World, id: number): boolean {
  const wire = world.wires.get(id);
  if (!wire) return false;
  detach(world, wire);
  emit(world, 'edit', { op: 'unwire', id });
  return true;
}

/** True when the setting exists, `value` is on its grid and differs from the current one. */
export function setSetting(world: World, id: number, setting: string, value: number): boolean {
  const station = world.stations.get(id);
  const row = station?.row.settings.find(s => s.name === setting);
  if (!station || !row || !fits(row, value) || station.settings[setting] === value) return false;
  station.settings[setting] = value;
  emit(world, 'edit', { op: 'set', id, setting, value });
  return true;
}

/** Takes a station off the board with its items and its wires. The items are gone, not held. */
export function removeStation(world: World, id: number): void {
  const station = world.stations.get(id);
  if (!station) return;
  const gone = [
    ...[...station.queues.values()].flatMap(q => q.items),
    ...station.work.map(w => w.item),
    ...[...station.outlets.values()].flatMap(o => o.items),
  ];
  for (const item of gone) {
    world.items.delete(item);
    emit(world, 'item', { op: 'discarded', id: item, part: id });
  }
  for (const wire of [...world.wires.values()]) if (wire.from === id || wire.to === id) detach(world, wire);
  world.stations.delete(id);
}

/** A new item, at the end of an output port's line. A change carries its four hidden quality fields. */
export function makeItem(world: World, part: number, port: string, spec: NewItem): number {
  const id = world.nextItemId++;
  const data: Record<string, number | string> = { op: 'made', id, type: spec.type, part, port };
  if (spec.type !== 'release') data.difficulty = spec.difficulty;
  if (spec.type === 'change') {
    world.items.set(id, newChange(id, spec.quality, spec.difficulty, 1));
    for (const field of QUALITY) data[field] = spec.quality[field];
  } else {
    world.items.set(id, { id, ...spec });
  }
  world.stations.get(part)!.outlets.get(port)!.items.push(id);
  emit(world, 'item', data);
  return id;
}

/**
 * An item enters work. It takes the row's time and bills the row's tokens, both at the part's
 * effort now. `clarity` is how much of the work was written down for the run: a hand prompt
 * passes 1, wiring passes `ROLL.wiredClarity`. Returns the tokens billed.
 */
export function startWork(world: World, id: number, station: Station, item: number, clarity: number): number {
  const { row } = station;
  const effort = station.settings[EFFORT.name] ?? EFFORT.value;
  const { minutes, tokens } = terms(row, effort);
  station.work.push({ item, until: world.t + minutes, effort, clarity });
  emit(world, 'item', { op: 'started', id: item, part: id });
  if (tokens > 0) cost(world, row.account, tokens, row.kind);
  return tokens;
}

/** Items sitting at an output port nothing is wired to: the player's to move. */
export function heldForPlayer(world: World): number {
  let held = 0;
  for (const station of world.stations.values()) {
    for (const outlet of station.outlets.values()) if (outlet.wires.length === 0) held += outlet.items.length;
  }
  return held;
}
