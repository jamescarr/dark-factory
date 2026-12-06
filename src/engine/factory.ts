/**
 * The factory on the board: stations (placed parts at work), the wires between their ports, and
 * the items in queues, in work and at outputs. Everything here changes the world only by emitting
 * events. Behavior comes from each station's row; nothing here knows a part's kind.
 */
import { empty, forget, inherit, release } from './budget';
import { STRATEGY, strategyOf } from './deploy';
import type { Carries, Change, NewItem } from './item';
import { newChange, QUALITY } from './item';
import { cost } from './money';
import { fits, stepUp, type PartRow, type SettingRow } from './part';
import { EFFORT, terms } from './roll';
import { isFact, isRule, sameCondition, type Condition, type RouteRule } from './route';
import { holding } from './signal';
import { emit, type World } from './world';

/** Joins an output port to an input port that carries the same thing. */
export interface Wire {
  readonly id: number;
  readonly from: number;
  readonly fromPort: string;
  readonly to: number;
  readonly toPort: string;
  /** What the wire carries: the type of both its ports. */
  readonly carries: Carries;
  /** Read only when the output's rule is `by condition`; none takes every item. */
  condition: Condition | null;
  /** Items that have gone down the wire. */
  carried: number;
  /** The number a signal wire carries: the last one sent down it, 0 before any. Work wires carry none. */
  value: number;
}

/**
 * Reads a part or a work wire and sends what it reads to a signal input port, whenever the reading
 * changes. It never touches an item, a queue or a wire's flow. A part reads as the items it holds
 * (queued, in work and waiting at its outputs); a wire reads as the items that have gone down it.
 */
export interface Tap {
  readonly id: number;
  readonly on: 'part' | 'wire';
  /** The part's or the wire's id. */
  readonly target: number;
  readonly to: number;
  readonly toPort: string;
  /** The last reading sent; -1 before the first. */
  sent: number;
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
  /** Picks the wire for each item when there are several. */
  rule: RouteRule;
  /** Under `in turn`: the index of the wire that takes the next item. */
  turn: number;
}

export interface Station {
  readonly row: PartRow;
  readonly settings: Record<string, number>;
  readonly queues: Map<string, Queue>;
  readonly work: { readonly item: number; until: number; readonly effort: number; readonly clarity: number }[];
  readonly outlets: Map<string, Outlet>;
  /** Items a scripted part has made so far, and the minute it made the last one. */
  made: number;
  last: number;
  /** Items that have come in over any wire. */
  received: number;
  /** What each signal input port reads: the largest number on the wires and taps that feed it. A port nothing feeds has no entry. */
  readonly signals: Map<string, number>;
}

export function newStation(row: PartRow, t: number): Station {
  const queues = new Map<string, Queue>();
  const outlets = new Map<string, Outlet>();
  for (const port of row.ports) {
    if (port.dir === 'in') queues.set(port.name, { items: [], size: port.queue });
    else outlets.set(port.name, { items: [], wires: [], rule: 'first free', turn: 0 });
  }
  return {
    row,
    settings: Object.fromEntries(row.settings.map(s => [s.name, s.value])),
    queues,
    work: [],
    outlets,
    made: 0,
    last: t,
    received: 0,
    signals: new Map(),
  };
}

/** A wire from an output port to an input port of the same type. The only wiring rule. */
export function addWire(world: World, from: number, fromPort: string, to: number, toPort: string): boolean {
  const source = world.stations.get(from)?.row.ports.find(p => p.dir === 'out' && p.name === fromPort);
  const target = world.stations.get(to)?.row.ports.find(p => p.dir === 'in' && p.name === toPort);
  if (!source || !target || source.carries !== target.carries) return false;
  const outlet = world.stations.get(from)!.outlets.get(fromPort)!;
  if (outlet.wires.some(w => w.to === to && w.toPort === toPort)) return false;
  const wire: Wire = { id: world.nextWireId++, from, fromPort, to, toPort, carries: source.carries, condition: null, carried: 0, value: 0 };
  world.wires.set(wire.id, wire);
  outlet.wires.push(wire);
  emit(world, 'edit', { op: 'wire', id: wire.id, from, fromPort, to, toPort });
  if (wire.carries === 'signal') settle(world, to, toPort);
  return true;
}

function detach(world: World, wire: Wire): void {
  world.wires.delete(wire.id);
  const outlet = world.stations.get(wire.from)?.outlets.get(wire.fromPort);
  if (outlet) {
    const at = outlet.wires.indexOf(wire);
    outlet.wires.splice(at, 1);
    // The turn stays on the same wire, or on the next one when its wire went.
    if (at < outlet.turn) outlet.turn -= 1;
    if (outlet.turn >= outlet.wires.length) outlet.turn = 0;
  }
  if (wire.carries === 'signal') settle(world, wire.to, wire.toPort);
  dropTaps(world, tap => tap.on === 'wire' && tap.target === wire.id);
}

/**
 * Sets what a signal input port reads: the largest number on the wires that lead into it and the
 * taps that have sent to it. With nothing feeding it the port reads nothing, so a part is not held
 * by a wire that is gone.
 */
export function settle(world: World, id: number, port: string): void {
  const station = world.stations.get(id);
  if (!station) return;
  let reading: number | undefined;
  const read = (value: number) => {
    reading = reading === undefined ? value : Math.max(reading, value);
  };
  for (const wire of world.wires.values()) if (wire.carries === 'signal' && wire.to === id && wire.toPort === port) read(wire.value);
  for (const tap of world.taps.values()) if (tap.to === id && tap.toPort === port && tap.sent >= 0) read(tap.sent);
  if (reading === undefined) station.signals.delete(port);
  else station.signals.set(port, reading);
}

/**
 * Puts `value` on every signal wire that leaves an output port. A wire that already carries it is
 * told nothing. Returns the number of wires told.
 */
export function sendSignal(world: World, from: number, port: string, value: number): number {
  let told = 0;
  for (const wire of world.stations.get(from)?.outlets.get(port)?.wires ?? []) {
    if (wire.carries !== 'signal' || wire.value === value) continue;
    wire.value = value;
    told += 1;
    settle(world, wire.to, wire.toPort);
    emit(world, 'signal', { wire: wire.id, part: wire.to, port: wire.toPort, value });
  }
  return told;
}

function dropTaps(world: World, gone: (tap: Tap) => boolean): void {
  for (const tap of [...world.taps.values()]) {
    if (!gone(tap)) continue;
    world.taps.delete(tap.id);
    settle(world, tap.to, tap.toPort);
  }
}

export function removeWire(world: World, id: number): boolean {
  const wire = world.wires.get(id);
  if (!wire) return false;
  detach(world, wire);
  emit(world, 'edit', { op: 'unwire', id });
  return true;
}

/** True when the setting exists, nothing but an act changes it, `value` is on its grid and differs from the current one. */
export function setSetting(world: World, id: number, setting: string, value: number): boolean {
  const station = world.stations.get(id);
  const row = station?.row.settings.find(s => s.name === setting);
  if (!station || !row || row.act !== undefined || !fits(row, value) || station.settings[setting] === value) return false;
  station.settings[setting] = value;
  emit(world, 'edit', { op: 'set', id, setting, value });
  return true;
}

/** The station and row of a setting that an act raises, when it has room to rise. */
function raisable(world: World, id: number, setting: string): { station: Station; row: SettingRow } | null {
  const station = world.stations.get(id);
  const row = station?.row.settings.find(s => s.name === setting);
  if (!station || !row || row.act === undefined || !(station.settings[setting]! < row.max)) return null;
  return { station, row };
}

/** True when the part has the setting, an act raises it and it is not at its top. */
export function canRaise(world: World, id: number, setting: string): boolean {
  return raisable(world, id, setting) !== null;
}

/** Raises an act's setting one step. False when it cannot rise. */
export function raiseSetting(world: World, id: number, setting: string): boolean {
  const found = raisable(world, id, setting);
  if (!found) return false;
  const value = stepUp(found.row, found.station.settings[setting]!);
  found.station.settings[setting] = value;
  emit(world, 'edit', { op: 'set', id, setting, value });
  return true;
}

/** An item that is gone from the world, not held: its tank goes back to the root. */
export function discard(world: World, part: number, item: number): void {
  world.items.delete(item);
  forget(world, item);
  emit(world, 'item', { op: 'discarded', id: item, part });
}

/** Takes a station off the board with its items, its tank and its wires. The items are gone, not held. */
export function removeStation(world: World, id: number): void {
  const station = world.stations.get(id);
  if (!station) return;
  const gone = [
    ...[...station.queues.values()].flatMap(q => q.items),
    ...station.work.map(w => w.item),
    ...[...station.outlets.values()].flatMap(o => o.items),
  ];
  for (const item of gone) discard(world, id, item);
  empty(world, id);
  // A stage the part was working waits for a hand again; the tokens it drew stay spent.
  for (const incident of world.production.incidents.values()) if (incident.responder === id) incident.responder = null;
  for (const wire of [...world.wires.values()]) if (wire.from === id || wire.to === id) detach(world, wire);
  dropTaps(world, tap => (tap.on === 'part' && tap.target === id) || tap.to === id);
  world.stations.delete(id);
}

/** True when the port is an output that carries work, the rule is one of the four and it is not the current one. */
export function setRule(world: World, id: number, port: string, rule: string): boolean {
  const station = world.stations.get(id);
  const outlet = station?.outlets.get(port);
  const row = station?.row.ports.find(p => p.dir === 'out' && p.name === port);
  if (!outlet || !row || row.carries === 'signal' || !isRule(rule) || outlet.rule === rule) return false;
  outlet.rule = rule;
  outlet.turn = 0;
  emit(world, 'edit', { op: 'rule', id, port, rule });
  return true;
}

/** True when the wire carries work, the condition asks about a known fact and it differs from the current one. */
export function setCondition(world: World, id: number, condition: Condition | null): boolean {
  const wire = world.wires.get(id);
  if (!wire || wire.carries === 'signal' || sameCondition(wire.condition, condition)) return false;
  if (condition !== null && (!isFact(condition.fact) || !Number.isFinite(condition.value))) return false;
  wire.condition = condition;
  if (condition === null) emit(world, 'edit', { op: 'uncondition', wire: id });
  else emit(world, 'edit', { op: 'condition', wire: id, fact: condition.fact, test: condition.test, value: condition.value });
  return true;
}

/** A tap on a part or a work wire, feeding a signal input port. Refused when either end is missing or it repeats a tap. */
export function addTap(world: World, on: 'part' | 'wire', target: number, to: number, toPort: string): boolean {
  if (on === 'part' ? !world.stations.has(target) : (world.wires.get(target)?.carries ?? 'signal') === 'signal') return false;
  const port = world.stations.get(to)?.row.ports.find(p => p.dir === 'in' && p.name === toPort);
  if (!port || port.carries !== 'signal') return false;
  for (const tap of world.taps.values()) {
    if (tap.on === on && tap.target === target && tap.to === to && tap.toPort === toPort) return false;
  }
  const tap: Tap = { id: world.nextTapId++, on, target, to, toPort, sent: -1 };
  world.taps.set(tap.id, tap);
  emit(world, 'edit', { op: 'tap', id: tap.id, on, target, to, toPort });
  return true;
}

export function removeTap(world: World, id: number): boolean {
  const tap = world.taps.get(id);
  if (!tap) return false;
  world.taps.delete(id);
  settle(world, tap.to, tap.toPort);
  emit(world, 'edit', { op: 'untap', id });
  return true;
}

/** The items a part holds: queued, in work and waiting at its outputs. */
export function load(station: Station): number {
  let held = station.work.length;
  for (const queue of station.queues.values()) held += queue.items.length;
  for (const outlet of station.outlets.values()) held += outlet.items.length;
  return held;
}

/**
 * A new item, at the end of an output port's line. A change carries its four hidden quality fields.
 * A ticket or a change may carry the need it answers, a hidden number like the quality fields.
 */
export function makeItem(world: World, part: number, port: string, spec: NewItem): number {
  const id = world.nextItemId++;
  const data: Record<string, number | string> = { op: 'made', id, type: spec.type, part, port };
  if (spec.type !== 'release') {
    data.difficulty = spec.difficulty;
    if (spec.need !== undefined) data.need = spec.need;
  }
  if (spec.type === 'change') {
    world.items.set(id, newChange(id, spec.quality, spec.difficulty, 1, spec.need));
    for (const field of QUALITY) data[field] = spec.quality[field];
  } else if (spec.type === 'release') {
    world.items.set(id, { id, type: 'release', changes: [] });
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
 * passes 1, a part's own trigger passes its template's clarity. Returns the tokens billed.
 */
export function startWork(world: World, id: number, station: Station, item: number, clarity: number): number {
  const { row } = station;
  const effort = station.settings[EFFORT.name] ?? EFFORT.value;
  const { minutes, tokens } = terms(row, effort, world.permanent.size);
  station.work.push({ item, until: world.t + minutes, effort, clarity });
  emit(world, 'item', { op: 'started', id: item, part: id });
  if (tokens > 0) cost(world, row.account, tokens, row.kind);
  return tokens;
}

/**
 * A part that deploys merges any unmerged change that reaches it, over a wire or by hand, in the
 * minute it arrives: a change wired from a worker straight to a deploy ships, and a `merge` part in
 * front of it stays an optional gate. Any other item, and any other part, is left as it is.
 * Whatever is left of the change's tank goes back to the root, as it does when a `merge` part
 * finishes it.
 */
export function arrive(world: World, id: number, station: Station, item: number): void {
  const change = world.items.get(item);
  if (!station.row.deploys || change?.type !== 'change' || change.merged) return;
  change.merged = true;
  emit(world, 'item', { op: 'merged', id: item, part: id });
  release(world, item);
}

/** The changes waiting in a part's queues, oldest first. Every one was merged when it arrived. */
function changesWaiting(world: World, station: Station): Change[] {
  const waiting: Change[] = [];
  for (const queue of station.queues.values()) {
    for (const id of queue.items) {
      const item = world.items.get(id);
      if (item?.type === 'change') waiting.push(item);
    }
  }
  return waiting;
}

/** True when the part deploys, has a free slot and a change waits in its queue. */
export function canDeploy(world: World, id: number): boolean {
  const station = world.stations.get(id);
  if (!station?.row.deploys || station.work.length >= station.row.capacity || holding(station)) return false;
  return changesWaiting(world, station).length > 0;
}

/**
 * Takes every change waiting at a deploying part into one release and puts the release in
 * work. The changes now live inside the release; they are no longer items of their own. `by` says
 * what fired it. The release is the part's to send on when the work is done, and it goes live only
 * when it reaches production.
 */
export function startDeploy(world: World, id: number, by: string): void {
  const station = world.stations.get(id)!;
  const changes = changesWaiting(world, station);
  const taken = new Set(changes.map(change => change.id));
  for (const queue of station.queues.values()) {
    queue.items.splice(0, queue.items.length, ...queue.items.filter(item => !taken.has(item)));
  }
  for (const change of changes) world.items.delete(change.id);
  const release = world.nextItemId++;
  const strategy = station.settings[STRATEGY.name] ?? 0;
  world.items.set(release, { id: release, type: 'release', changes, strategy });
  for (const change of changes) emit(world, 'item', { op: 'released', id: change.id, release, part: id });
  emit(world, 'deploy', { op: 'started', id: release, part: id, changes: changes.length, by, ...(strategy > 0 ? { strategy: strategyOf(strategy).name } : {}) });
  startWork(world, id, station, release, 1);
}

/** A new item like `of`, with the same type, quality and history, in no line yet. A copy of a change is not merged until it is merged itself. */
export function copyItem(world: World, of: number, part: number, port: string): number {
  const original = world.items.get(of)!;
  const id = world.nextItemId++;
  world.items.set(id, original.type === 'change' ? { ...original, id, merged: false } : { ...original, id });
  emit(world, 'item', { op: 'copied', id, of, part, port });
  inherit(world, of, id);
  return id;
}

/** Items the player holds: on the desk, and sitting at an output port nothing is wired to. */
export function heldForPlayer(world: World): number {
  let held = world.hand.desk.length;
  for (const station of world.stations.values()) {
    for (const outlet of station.outlets.values()) if (outlet.wires.length === 0) held += outlet.items.length;
  }
  return held;
}
