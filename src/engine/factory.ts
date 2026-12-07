/**
 * The factory on the board: stations (placed parts at work), the wires between their ports, and
 * the items in queues, in work and at outputs. Everything here changes the world only by emitting
 * events. Behavior comes from each station's row; nothing here knows a part's kind.
 */
import { ADVICE, bills } from './advice';
import { empty, forget, inherit, release } from './budget';
import { contextFor } from './codebase';
import { saved, sessionFor, type Session } from './ceiling';
import { burdenFor } from './debt';
import { aidFor } from './knowledge';
import { STRATEGY, strategyOf } from './deploy';
import { gatewayOf, priceOf } from './gateway';
import type { Carries, Change, NewItem } from './item';
import { KINDS, newChange, QUALITY, sizeOf } from './item';
import { cost } from './money';
import { fits, stepUp, type PartRow, type SettingRow } from './part';
import { REASONS, type Reason } from './reasons';
import { effortOf, terms } from './roll';
import { isFact, isRule, sameCondition, type Condition, type RouteRule } from './route';
import { holding } from './signal';
import { VERSION, versionRefusal } from './versions';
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
 * (queued, in work and waiting at its outputs), and a part that serves as the users it carries now; a wire reads as the items that have gone down it.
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
  /**
   * `start` is the minute the item entered work and `until` the minute it is done; `round` counts from 1: the look a gate that reworks is on for the item.
   * `reach` is the share of its model's reach the run keeps: 1 at its own provider, less once a gateway has moved it.
   * `advice` is the reach the advisor wired to the worker sent when the run started: 0 with none.
   * `context` is what the run carries of the codebase when it began; 0 for a part without a model.
   * `burden` is what debt adds to the price of the run, as a multiple of the price with none; 1 for a part without a model.
   * `aid` is what the knowledge the run began with adds to the mean of its fit, or takes off it; 0 with no knowledge base placed.
   * `session` is what the context ceiling makes of the run: the context it rolls against its model's ceiling, its sessions and compactions (see `ceiling.ts`).
   */
  readonly work: { readonly item: number; readonly start: number; until: number; readonly effort: number; readonly clarity: number; readonly round: number; reach: number; readonly advice: number; readonly context: number; readonly burden: number; readonly aid: number; readonly session: Session }[];
  readonly outlets: Map<string, Outlet>;
  /** Items a scripted part has made so far, and the minute it made the last one. */
  made: number;
  last: number;
  /** Items that have come in over any wire. */
  received: number;
  /** What each signal input port reads: the largest number on the wires and taps that feed it. A port nothing feeds has no entry. */
  readonly signals: Map<string, number>;
  /** The round a gate that reworks starts next for an item it failed and has rounds left for, by item id. */
  readonly rounds: Map<number, number>;
  /** Items it has taken out of the backlog itself, by kind in `KINDS` order: what a `mix` setting measures its shares against. */
  readonly pulled: number[];
  /** The clarity of the last run it started on its own while a gateway was placed, for the gateway's cache; -1 before one. */
  template: number;
  /** The context of the last run it started, which the next run's context cache is checked against; -1 before one. */
  lastContext: number;
  /** The changes a part that joins holds for plans still waiting for a piece, by plan id, in the order they came. */
  readonly pieces: Map<number, number[]>;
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
    rounds: new Map(),
    pulled: KINDS.map(() => 0),
    template: -1,
    lastContext: -1,
    pieces: new Map(),
  };
}

/** Why a wire from an output port to an input port cannot be drawn: the only wiring rule is that both ports carry the same thing. Null when it can. */
export function wireRefusal(world: World, from: number, fromPort: string, to: number, toPort: string): Reason | null {
  const source = world.stations.get(from);
  const target = world.stations.get(to);
  if (!source || !target) return REASONS.noSuchPart;
  const out = source.row.ports.find(p => p.dir === 'out' && p.name === fromPort);
  if (!out) return REASONS.noSuchOutput;
  const into = target.row.ports.find(p => p.dir === 'in' && p.name === toPort);
  if (!into) return REASONS.noSuchInput;
  if (out.carries !== into.carries) return REASONS.portsDiffer;
  return source.outlets.get(fromPort)!.wires.some(w => w.to === to && w.toPort === toPort) ? REASONS.wireDrawn : null;
}

/** Draws a wire. The caller has checked `wireRefusal`. */
export function addWire(world: World, from: number, fromPort: string, to: number, toPort: string): void {
  const source = world.stations.get(from)!.row.ports.find(p => p.dir === 'out' && p.name === fromPort)!;
  const outlet = world.stations.get(from)!.outlets.get(fromPort)!;
  const wire: Wire = { id: world.nextWireId++, from, fromPort, to, toPort, carries: source.carries, condition: null, carried: 0, value: 0 };
  world.wires.set(wire.id, wire);
  outlet.wires.push(wire);
  emit(world, 'edit', { op: 'wire', id: wire.id, from, fromPort, to, toPort });
  if (wire.carries === 'signal') settle(world, to, toPort);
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

/** Takes a wire away. The caller has checked `unwireRefusal`. */
export function removeWire(world: World, id: number): void {
  detach(world, world.wires.get(id)!);
  emit(world, 'edit', { op: 'unwire', id });
}

export function unwireRefusal(world: World, id: number): Reason | null {
  return world.wires.has(id) ? null : REASONS.noSuchWire;
}

/** Why a setting cannot be set: it must exist, nothing but an act changes it, `value` is on its grid and differs from the current one. */
export function settingRefusal(world: World, id: number, setting: string, value: number): Reason | null {
  const station = world.stations.get(id);
  if (!station) return REASONS.noSuchPart;
  const row = station.row.settings.find(s => s.name === setting);
  if (!row) return REASONS.noSuchSetting;
  if (row.act !== undefined) return REASONS.settingByAct;
  if (!fits(row, value)) return REASONS.settingOffGrid;
  if (station.settings[setting] === value) return REASONS.settingAlreadySo;
  return setting === VERSION.name ? versionRefusal(world, station, value) : null;
}

/** Sets a setting. The caller has checked `settingRefusal`. */
export function setSetting(world: World, id: number, setting: string, value: number): void {
  world.stations.get(id)!.settings[setting] = value;
  emit(world, 'edit', { op: 'set', id, setting, value });
}

/** Why an act cannot raise a setting a step: the part has it, an act raises it and it is not at its top. */
export function raiseRefusal(world: World, id: number, setting: string): Reason | null {
  const station = world.stations.get(id);
  if (!station) return REASONS.noSuchPart;
  const row = station.row.settings.find(s => s.name === setting);
  if (!row) return REASONS.noSuchSetting;
  if (row.act === undefined) return REASONS.settingNotByAct;
  return station.settings[setting]! < row.max ? null : REASONS.settingAtTop;
}

/** Raises an act's setting one step. The caller has checked `raiseRefusal`. */
export function raiseSetting(world: World, id: number, setting: string): void {
  const station = world.stations.get(id)!;
  const value = stepUp(station.row.settings.find(s => s.name === setting)!, station.settings[setting]!);
  station.settings[setting] = value;
  emit(world, 'edit', { op: 'set', id, setting, value });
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
    ...[...station.pieces.values()].flat(),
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

/** Why an output port cannot take a rule: it must be an output that carries work, the rule one of the four and not the current one. */
export function ruleRefusal(world: World, id: number, port: string, rule: string): Reason | null {
  const station = world.stations.get(id);
  if (!station) return REASONS.noSuchPart;
  const row = station.row.ports.find(p => p.dir === 'out' && p.name === port);
  if (!row) return REASONS.noSuchOutput;
  if (row.carries === 'signal') return REASONS.signalHasNoRule;
  if (!isRule(rule)) return REASONS.noSuchRule;
  return station.outlets.get(port)!.rule === rule ? REASONS.ruleAlreadySo : null;
}

/** Sets an output's rule. The caller has checked `ruleRefusal`. */
export function setRule(world: World, id: number, port: string, rule: RouteRule): void {
  const outlet = world.stations.get(id)!.outlets.get(port)!;
  outlet.rule = rule;
  outlet.turn = 0;
  emit(world, 'edit', { op: 'rule', id, port, rule });
}

/** Why a wire cannot take a condition: it must carry work, the condition must ask about a known fact and differ from the current one. */
export function conditionRefusal(world: World, id: number, condition: Condition | null): Reason | null {
  const wire = world.wires.get(id);
  if (!wire) return REASONS.noSuchWire;
  if (wire.carries === 'signal') return REASONS.signalHasNoCondition;
  if (condition !== null && (!isFact(condition.fact) || !Number.isFinite(condition.value))) return REASONS.noSuchFact;
  return sameCondition(wire.condition, condition) ? REASONS.conditionAlreadySo : null;
}

/** Sets or clears a wire's condition. The caller has checked `conditionRefusal`. */
export function setCondition(world: World, id: number, condition: Condition | null): void {
  world.wires.get(id)!.condition = condition;
  if (condition === null) emit(world, 'edit', { op: 'uncondition', wire: id });
  else emit(world, 'edit', { op: 'condition', wire: id, fact: condition.fact, test: condition.test, value: condition.value });
}

/** Why a tap on a part or a work wire cannot feed a signal input port: both ends must exist and the tap must be new. */
export function tapRefusal(world: World, on: 'part' | 'wire', target: number, to: number, toPort: string): Reason | null {
  if (on === 'part' ? !world.stations.has(target) : !world.wires.has(target)) return on === 'part' ? REASONS.noSuchPart : REASONS.noSuchWire;
  if (on === 'wire' && world.wires.get(target)!.carries === 'signal') return REASONS.tapNeedsWork;
  const station = world.stations.get(to);
  if (!station) return REASONS.noSuchPart;
  const port = station.row.ports.find(p => p.dir === 'in' && p.name === toPort);
  if (!port) return REASONS.noSuchInput;
  if (port.carries !== 'signal') return REASONS.portTakesNoSignal;
  for (const tap of world.taps.values()) {
    if (tap.on === on && tap.target === target && tap.to === to && tap.toPort === toPort) return REASONS.tapPlaced;
  }
  return null;
}

/** Places a tap. The caller has checked `tapRefusal`. */
export function addTap(world: World, on: 'part' | 'wire', target: number, to: number, toPort: string): void {
  const tap: Tap = { id: world.nextTapId++, on, target, to, toPort, sent: -1 };
  world.taps.set(tap.id, tap);
  emit(world, 'edit', { op: 'tap', id: tap.id, on, target, to, toPort });
}

export function untapRefusal(world: World, id: number): Reason | null {
  return world.taps.has(id) ? null : REASONS.noSuchTap;
}

/** Takes a tap away. The caller has checked `untapRefusal`. */
export function removeTap(world: World, id: number): void {
  const tap = world.taps.get(id)!;
  world.taps.delete(id);
  settle(world, tap.to, tap.toPort);
  emit(world, 'edit', { op: 'untap', id });
}

/** The items a part holds: queued, in work and waiting at its outputs. */
export function load(station: Station): number {
  let held = station.work.length;
  for (const group of station.pieces.values()) held += group.length;
  for (const queue of station.queues.values()) held += queue.items.length;
  for (const outlet of station.outlets.values()) held += outlet.items.length;
  return held;
}

/**
 * A new item, at the end of an output port's line, or in no line yet when `queued` is false: the part
 * that made it is about to start work on it. A change carries its four hidden quality fields.
 * A ticket or a change may carry the need it answers, a hidden number like the quality fields.
 */
export function makeItem(world: World, part: number, port: string, spec: NewItem, queued = true): number {
  const id = world.nextItemId++;
  const data: Record<string, number | string | boolean> = { op: 'made', id, type: spec.type, part, port };
  if (spec.type !== 'release') {
    data.difficulty = spec.difficulty;
    data.size = spec.size;
    data.clarity = spec.clarity;
    data.kind = spec.kind;
    if (spec.modules !== undefined) data.modules = spec.modules;
    if (spec.need !== undefined) data.need = spec.need;
    if (spec.type === 'ticket' && spec.plan) data.plan = spec.plan.id;
    if (spec.type === 'ticket' && spec.gardened) data.gardened = true;
  }
  if (spec.type === 'change') {
    const change = newChange(id, spec.quality, spec.difficulty, spec.size, spec.clarity, spec.kind, 1, spec.need);
    if (spec.modules !== undefined) change.modules = spec.modules;
    world.items.set(id, change);
    for (const field of QUALITY) data[field] = spec.quality[field];
  } else if (spec.type === 'release') {
    world.items.set(id, { id, type: 'release', changes: [] });
  } else {
    world.items.set(id, { id, ...spec });
  }
  if (queued) world.stations.get(part)!.outlets.get(port)!.items.push(id);
  emit(world, 'item', data);
  return id;
}

/**
 * An item enters work. It takes the row's time and bills the row's tokens, both at the part's
 * effort now and, for a part with a model, at the context the codebase gives the run (see
 * `codebase.ts`) and the burden debt gives it (see `debt.ts`). `clarity` is how much of the work was written down for the run: a hand prompt
 * passes 1, a part's own trigger passes its template's clarity and `own`. A gateway may change
 * the price and the reach of the run (see `gateway.ts`), and an advisor wired to the part bills its
 * own tokens and lifts the run (see `advice.ts`). A part whose context has not changed since its last run
 * saves what `saved` says, and a compactor bills for the compactions (see `ceiling.ts`); the cache is keyed on
 * the context of the codebase and the knowledge, not on the ticket. Returns the tokens the part billed, the advisor's and the compactor's not among them.
 */
export function startWork(world: World, id: number, station: Station, item: number, clarity: number, own = false): number {
  const { row } = station;
  const effort = effortOf(station.settings);
  const context = contextFor(world, row);
  const burden = burdenFor(world, row);
  const size = sizeOf(world.items.get(item));
  const { minutes: plain, tokens: base } = terms(row, effort, world.permanent.size, context, size, burden);
  const session = sessionFor(world, row, size, context);
  const minutes = session.minutes === 1 ? plain : Math.max(1, Math.round(plain * session.minutes));
  const price = priceOf(world, station, own ? clarity : null);
  const tokens = (base - saved(world, station, context, size, burden)) * price.rate;
  station.lastContext = context;
  if (own) station.template = gatewayOf(world) ? clarity : -1;
  station.work.push({ item, start: world.t, until: world.t + minutes, effort, clarity, round: station.rounds.get(item) ?? 1, reach: price.via?.reach ?? 1, advice: station.signals.get(ADVICE.name) ?? 0, context, burden, aid: aidFor(world), session });
  const started: Record<string, number | string | boolean> = { op: 'started', id: item, part: id, tokens };
  if (session.past) {
    started.past = true;
    started.compactions = session.compactions;
  }
  emit(world, 'item', started);
  if (tokens > 0) cost(world, row.account, tokens, row.kind);
  if (session.tokens > 0 && row.account === 'tokens') cost(world, 'tokens', session.tokens, session.by);
  for (const bill of bills(world, station)) if (bill.tokens > 0) cost(world, 'tokens', bill.tokens, bill.kind);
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
export function changesWaiting(world: World, station: Station): Change[] {
  const waiting: Change[] = [];
  for (const queue of station.queues.values()) {
    for (const id of queue.items) {
      const item = world.items.get(id);
      if (item?.type === 'change') waiting.push(item);
    }
  }
  return waiting;
}

/** Why a part cannot deploy now: it must deploy, have a free slot and have a change waiting in its queue. */
export function deployRefusal(world: World, id: number): Reason | null {
  const station = world.stations.get(id);
  if (!station) return REASONS.noSuchPart;
  if (!station.row.deploys) return REASONS.notADeployPart;
  if (station.work.length >= station.row.capacity) return REASONS.noFreeSlot;
  if (holding(station)) return REASONS.heldBySignal;
  return changesWaiting(world, station).length > 0 ? null : REASONS.nothingWaits;
}

/** True when `deployRefusal` has nothing to say. */
export function canDeploy(world: World, id: number): boolean {
  return deployRefusal(world, id) === null;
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
