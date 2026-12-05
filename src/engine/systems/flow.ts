/**
 * Flow: items move through the factory one game minute at a time. Everything is read from the
 * rows: how long a part works, how many items it works at once, what a queue holds, where an
 * output's wires lead. Nothing here names a part kind.
 *
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires, then parts start new work.
 */
import { heldForPlayer, makeItem, type Outlet, type Station } from '../factory';
import { ITEM_TYPES, QUALITY, type Quality } from '../item';
import { cost } from '../money';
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

function push(world: World, id: number, outlet: Outlet): void {
  while (outlet.items.length > 0) {
    const item = outlet.items[0]!;
    const wire = outlet.wires.find(w => {
      const queue = world.stations.get(w.to)?.queues.get(w.toPort);
      return queue !== undefined && queue.items.length < queue.size;
    });
    if (!wire) return;
    outlet.items.shift();
    world.stations.get(wire.to)!.queues.get(wire.toPort)!.items.push(item);
    emit(world, 'item', { op: 'queued', id: item, part: wire.to, port: wire.toPort, wire: wire.id, from: id });
  }
}

function emitScripted(world: World, id: number, station: Station): void {
  const { settings, row } = station;
  if (station.made >= settings.count! || world.t - station.last < settings.every!) return;
  const type = ITEM_TYPES[settings.item!];
  const port = row.ports.find(p => p.dir === 'out' && p.carries === type);
  if (!type || !port) return;
  const quality = Object.fromEntries(QUALITY.map(field => [field, settings[field]!])) as unknown as Quality;
  const need = settings.need! >= 0 ? settings.need : undefined;
  const item = makeItem(world, id, port.name, type, quality, need);
  // A scripted change that counts as merged says so the way a merge part does.
  if (type === 'change' && settings.merged === 1) emit(world, 'item', { op: 'merged', id: item, part: id });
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
    for (const [id, station] of world.stations) for (const outlet of station.outlets.values()) push(world, id, outlet);
    for (const [id, station] of world.stations) {
      if (backedUp(station)) continue;
      if (station.row.scripted) emitScripted(world, id, station);
      start(world, id, station);
    }
  },
  readings: world => [{ key: 'held for player', value: `${heldForPlayer(world)} of ${world.items.size}` }],
};
