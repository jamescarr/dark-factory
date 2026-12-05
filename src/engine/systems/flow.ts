/**
 * Flow: items move through the factory one game minute at a time. Everything is read from the
 * rows: how long a part works, how many items it works at once, what a queue holds, where an
 * output's wires lead. Nothing here names a part kind.
 *
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires by the output's rule, then parts
 * start new work. Taps read last and only report; they never touch an item.
 */
import { copyItem, heldForPlayer, load, makeItem, type Outlet, type Station, type Wire } from '../factory';
import { ITEM_TYPES, QUALITY, type Quality } from '../item';
import { cost } from '../money';
import { meets } from '../route';
import type { System } from '../system';
import { emit, type World } from '../world';

/** True when an output with wires still holds items: the line behind it is stalled. */
function backedUp(station: Station): boolean {
  for (const outlet of station.outlets.values()) if (outlet.wires.length > 0 && outlet.items.length > 0) return true;
  return false;
}

function finish(world: World, id: number, station: Station): void {
  const { work } = station;
  const done = station.outlets.get('done');
  for (let i = 0; i < work.length; ) {
    const entry = work[i]!;
    if (entry.until > world.t) {
      i++;
      continue;
    }
    work.splice(i, 1);
    done?.items.push(entry.item);
    emit(world, 'item', { op: 'out', id: entry.item, part: id, port: 'done' });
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
  const quality = Object.fromEntries(QUALITY.map(field => [field, settings[field]!])) as unknown as Quality;
  makeItem(world, id, port.name, type, quality);
  station.made += 1;
  station.last = world.t;
}

function start(world: World, id: number, station: Station): void {
  const { row, work, queues } = station;
  while (work.length < row.capacity) {
    const queue = [...queues.values()].find(q => q.items.length > 0);
    if (!queue) return;
    const item = queue.items.shift()!;
    work.push({ item, until: world.t + row.time });
    emit(world, 'item', { op: 'started', id: item, part: id });
    if (row.cost > 0) cost(world, row.account, row.cost, row.kind);
  }
}

export const flow: System<null> = {
  name: 'flow',
  init: () => null,
  tick(world) {
    for (const [id, station] of world.stations) finish(world, id, station);
    for (const [id, station] of world.stations) for (const [port, outlet] of station.outlets) push(world, id, port, outlet);
    for (const [id, station] of world.stations) {
      if (backedUp(station)) continue;
      if (station.row.scripted) emitScripted(world, id, station);
      start(world, id, station);
    }
    listen(world);
  },
  readings: world => [
    { key: 'held for player', value: `${heldForPlayer(world)} of ${world.items.size}` },
    { key: 'received', value: received(world) },
  ],
};
