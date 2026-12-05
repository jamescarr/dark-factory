/**
 * Flow: items move through the factory one game minute at a time. Everything is read from the
 * rows: how long a part works, how many items it works at once, what a queue holds, where an
 * output's wires lead. Nothing here names a part kind.
 *
 * A part with a model runs each item it finishes (see `roll.ts`): a ticket comes out as a change
 * whose quality fields are rolled, and a change worked again is rolled again. A part with a lens
 * looks at each change it finishes (see `lens.ts`): a change with a defect the lens caught leaves
 * by `failed` with a failure report; any other leaves by `done`. A part that merges marks each
 * change it finishes merged, once.
 *
 * Two triggers on a part's row settings replace the player's acts (see `trigger.ts`). With
 * `dispatch` on, a part pulls a ticket whenever a slot is free; off, tickets wait for a hand. Each
 * run a part starts on its own has the spec clarity of its `template`. A queue earlier in the
 * row's port order is served first, so work in progress (a rework) goes before a new ticket.
 *
 * Every pass a part starts on its own drains the item's token tank (see `tank.ts`). An item with
 * nothing left leaves by the part's `gave up` port; a part that discards what it finishes takes
 * it off the board. Passes made by hand drain nothing.
 *
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires by the output's rule, then parts
 * start new work. Taps read last and only report; they never touch an item.
 */
import { flake, halted, takePlant } from '../effect';
import { discard, copyItem, heldForPlayer, load, makeItem, startWork, type Outlet, type Station, type Wire } from '../factory';
import { ITEM_TYPES, QUALITY, newChange, type Change, type ItemType, type NewItem, type Quality } from '../item';
import { look, noted } from '../lens';
import { pass, refill, release } from '../budget';
import type { ModelRow } from '../part';
import { ROLL, roll } from '../roll';
import { meets } from '../route';
import type { System } from '../system';
import { DISPATCH, TEMPLATE } from '../trigger';
import { emit, type World } from '../world';

/** True when an output with wires still holds items: the line behind it is stalled. */
function backedUp(station: Station): boolean {
  for (const outlet of station.outlets.values()) if (outlet.wires.length > 0 && outlet.items.length > 0) return true;
  return false;
}

interface Tally {
  /** Changes a gate failed for a defect it caught, counted once per attempt however many gates caught it. */
  caught: number;
  /** Changes with nothing caught that a lens failed anyway. */
  falsePositives: number;
  /** What gates billed for starting work. */
  gateCost: number;
  /** Changes merged, by a part or by hand. */
  merged: number;
}

/**
 * The run: the item that worked in a part with a model comes out as a change whose quality fields
 * are rolled. A ticket becomes a change with the same id on attempt 1; a change worked again is a
 * reroll on the next attempt, helped by the failure report on the attempt before it. The `run`
 * event carries everything the roll was keyed, capped and lifted by.
 */
function run(world: World, id: number, model: ModelRow, entry: Station['work'][number]): void {
  const item = world.items.get(entry.item);
  if (!item || item.type === 'release') return;
  const attempt = item.type === 'change' ? item.attempt + 1 : 1;
  const { difficulty, need } = item;
  const report = item.type === 'change' ? item.report : null;
  const rolled = roll(world.seed, model, { item: item.id, attempt, difficulty, effort: entry.effort, clarity: entry.clarity, report });
  // A bad dependency puts a defect in the change that the lens it names cannot see.
  const plant = takePlant(world);
  const quality = plant ? { ...rolled, [plant.field]: Math.min(rolled[plant.field], plant.quality) } : rolled;
  const change = newChange(item.id, quality, difficulty, attempt, need);
  if (plant) change.planted = { field: plant.field, unseenBy: plant.unseenBy };
  world.items.set(item.id, change);
  const data: Record<string, number | string> = {
    id: item.id,
    part: id,
    tier: model.tier,
    attempt,
    difficulty,
    effort: entry.effort,
    clarity: entry.clarity,
    precision: report?.attempt === attempt - 1 ? report.precision : 0,
    named: report?.attempt === attempt - 1 ? report.fields.join(' ') : '',
    planted: plant?.field ?? '',
  };
  for (const field of QUALITY) data[field] = quality[field];
  emit(world, 'run', data);
}

/** A gate's verdict on a change: the failure report grows by what this gate caught, and the change is failed. */
function fail(world: World, id: number, station: Station, change: Change, tally: Tally): boolean {
  const { row } = station;
  const flaky = flake(world, row.lens!);
  const seen = look(world.seed, row.lens!, row.catchRates, row.falsePositiveRate + flaky, change);
  if (seen.fields.length === 0 && !seen.falsePositive) return false;
  if (seen.falsePositive && flaky > 0) world.outside.bounced += 1;
  const before = change.report?.attempt === change.attempt ? change.report : null;
  const named = noted(change, row.precision, seen);
  if (seen.fields.length > 0 && !before?.fields.length) tally.caught += 1;
  if (seen.falsePositive && !before) tally.falsePositives += 1;
  const data: Record<string, number | string | boolean> = {
    op: 'caught',
    id: change.id,
    part: id,
    attempt: change.attempt,
    precision: change.report!.precision,
    falsePositive: seen.falsePositive,
  };
  for (const field of QUALITY) data[field] = named.has(field);
  emit(world, 'item', data);
  return true;
}

function finish(world: World, id: number, station: Station, tally: Tally): void {
  const { work, row } = station;
  for (let i = 0; i < work.length; ) {
    const entry = work[i]!;
    if (entry.until > world.t) {
      i++;
      continue;
    }
    work.splice(i, 1);
    if (row.drops) {
      discard(world, id, entry.item);
      continue;
    }
    if (row.model) run(world, id, row.model, entry);
    const item = world.items.get(entry.item);
    const change = item?.type === 'change' ? item : null;
    const failed = change !== null && row.lens !== null && station.outlets.has('failed') && fail(world, id, station, change, tally);
    const port = failed ? 'failed' : 'done';
    const outlet = station.outlets.get(port);
    outlet?.items.push(entry.item);
    emit(world, 'item', { op: 'out', id: entry.item, part: id, port });
    let merged = false;
    if (change && !failed && row.merges && !change.merged) {
      merged = true;
      change.merged = true;
      emit(world, 'item', { op: 'merged', id: change.id, part: id });
    }
    // Done, or held for the player: what is left of the item's tank goes back to the root.
    if (merged || outlet?.wires.length === 0) release(world, entry.item);
  }
}

/** True when the wire's queue has room for one more. */
function room(world: World, wire: Wire): boolean {
  const queue = world.stations.get(wire.to)?.queues.get(wire.toPort);
  return queue !== undefined && queue.items.length < queue.size;
}

function deliver(world: World, from: number, wire: Wire, item: number): void {
  const station = world.stations.get(wire.to)!;
  station.queues.get(wire.toPort)!.items.push(item);
  station.received += 1;
  wire.carried += 1;
  emit(world, 'item', { op: 'queued', id: item, part: wire.to, port: wire.toPort, wire: wire.id, from });
}

/** Sends the item at the head of the outlet by the outlet's rule. False when it has to wait. */
function send(world: World, id: number, outlet: Outlet, port: string): boolean {
  const { wires } = outlet;
  const item = outlet.items[0]!;
  switch (outlet.rule) {
    case 'first free': {
      const wire = wires.find(w => room(world, w));
      if (!wire) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      return true;
    }
    case 'in turn': {
      const wire = wires[outlet.turn]!;
      if (!room(world, wire)) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      outlet.turn = (outlet.turn + 1) % wires.length;
      return true;
    }
    case 'by condition': {
      const found = world.items.get(item)!;
      const wire = wires.find(w => meets(found, w.condition) && room(world, w));
      if (!wire) return false;
      outlet.items.shift();
      deliver(world, id, wire, item);
      return true;
    }
    case 'copy to each': {
      if (!wires.every(w => room(world, w))) return false;
      outlet.items.shift();
      wires.forEach((wire, i) => deliver(world, id, wire, i === 0 ? item : copyItem(world, item, id, port)));
      return true;
    }
  }
}

function scripted(type: ItemType, settings: Readonly<Record<string, number>>): NewItem {
  const difficulty = settings.difficulty!;
  const answers = settings.need! >= 0 ? { need: settings.need! } : {};
  switch (type) {
    case 'ticket':
      return { type, difficulty, ...answers };
    case 'change': {
      const quality = Object.fromEntries(QUALITY.map(field => [field, settings[field]!])) as unknown as Quality;
      return { type, difficulty, quality, ...answers };
    }
    case 'release':
      return { type };
  }
}

function push(world: World, id: number, port: string, outlet: Outlet): void {
  while (outlet.items.length > 0 && outlet.wires.length > 0) if (!send(world, id, outlet, port)) return;
}

/** Each tap reads its target and, when the reading changed, sends it. A tap changes nothing in the flow. */
function listen(world: World): void {
  for (const tap of world.taps.values()) {
    const value = tap.on === 'part' ? load(world.stations.get(tap.target)!) : world.wires.get(tap.target)!.carried;
    if (value === tap.sent) continue;
    tap.sent = value;
    world.stations.get(tap.to)!.signals.set(tap.toPort, value);
    emit(world, 'signal', { tap: tap.id, part: tap.to, port: tap.toPort, value });
  }
}

/** Items received by each part a work wire leads into, in part order; `0` when no wire leads anywhere. */
function received(world: World): string {
  const ids = new Set<number>();
  for (const wire of world.wires.values()) if (wire.carries !== 'signal') ids.add(wire.to);
  if (ids.size === 0) return '0';
  return [...ids]
    .sort((a, b) => a - b)
    .map(id => world.stations.get(id)!.received)
    .join(' ');
}

function emitScripted(world: World, id: number, station: Station): void {
  const { settings, row } = station;
  if (station.made >= settings.count! || world.t - station.last < settings.every!) return;
  const type = ITEM_TYPES[settings.item!];
  const port = row.ports.find(p => p.dir === 'out' && p.carries === type);
  if (!type || !port) return;
  const item = makeItem(world, id, port.name, scripted(type, settings));
  // A scripted change that counts as merged is marked and announced the way a merge part does it.
  const change = world.items.get(item)!;
  if (change.type === 'change' && settings.merged === 1) {
    change.merged = true;
    emit(world, 'item', { op: 'merged', id: item, part: id });
  }
  station.made += 1;
  station.last = world.t;
}

/** An item that gave up leaves by the part's `gave up` port. When nothing is wired to take it, the player holds it and its tank goes back to the root. */
function giveUp(world: World, id: number, station: Station, item: number): void {
  const outlet = station.outlets.get('gave up')!;
  outlet.items.push(item);
  world.tanks.gaveUp += 1;
  emit(world, 'item', { op: 'gave up', id: item, part: id });
  if (outlet.wires.length === 0) release(world, item);
}

/**
 * Starts what the part may: the first queue, in the row's port order, whose head can pay for the
 * pass (see `budget.ts`), a ticket only while dispatch is on. A head that cannot pay yet waits and
 * the next queue is tried; a head with nothing left gives up and takes no slot.
 */
function start(world: World, id: number, station: Station, tally: Tally): void {
  const { row, work } = station;
  const clarity = station.settings[TEMPLATE.name] ?? ROLL.wiredClarity;
  const dispatching = station.settings[DISPATCH.name] !== 0;
  // A deploying part takes its changes in a deploy, never one at a time.
  for (let moved = true; moved && !row.deploys && work.length < row.capacity; ) {
    moved = false;
    for (const port of row.ports) {
      if (port.dir !== 'in' || (port.carries === 'ticket' && !dispatching)) continue;
      const queue = station.queues.get(port.name)!;
      const item = queue.items[0];
      if (item === undefined) continue;
      const verdict = pass(world, id, station, item);
      if (verdict === 'wait') continue;
      queue.items.shift();
      if (verdict === 'gave up') giveUp(world, id, station, item);
      else {
        const tokens = startWork(world, id, station, item, clarity);
        if (row.role === 'gate') tally.gateCost += tokens;
      }
      moved = true;
      break;
    }
  }
}

export const flow: System<Tally> = {
  name: 'flow',
  tuning: ROLL,
  init: () => ({ caught: 0, falsePositives: 0, gateCost: 0, merged: 0 }),
  on(_world, tally, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op === 'merged') tally.merged += 1;
    }
  },
  tick(world, tally) {
    refill(world);
    for (const [id, station] of world.stations) {
      // A halted part's work waits where it is: its clock does not run.
      if (halted(world, station)) for (const entry of station.work) entry.until += 1;
      else finish(world, id, station, tally);
    }
    for (const [id, station] of world.stations) for (const [port, outlet] of station.outlets) push(world, id, port, outlet);
    for (const [id, station] of world.stations) {
      if (backedUp(station) || halted(world, station)) continue;
      if (station.row.scripted) emitScripted(world, id, station);
      start(world, id, station, tally);
    }
    listen(world);
  },
  readings: (world, tally) => [
    { key: 'held for player', value: `${heldForPlayer(world)} of ${world.items.size}` },
    { key: 'received', value: received(world) },
    { key: 'caught', value: tally.caught },
    { key: 'false positives', value: tally.falsePositives },
    { key: 'gate cost', value: tally.gateCost },
    { key: 'merged', value: tally.merged },
  ],
};
