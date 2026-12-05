/**
 * Flow: items move through the factory one game minute at a time. Everything is read from the
 * rows: how long a part works, how many items it works at once, what a queue holds, where an
 * output's wires lead. Nothing here names a part kind.
 *
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires, then parts start new work.
 */
import { heldForPlayer, makeItem, startWork, type Outlet, type Station } from '../factory';
import { ITEM_TYPES, QUALITY, type ItemType, type NewItem, type Quality } from '../item';
import type { ModelRow } from '../part';
import { ROLL, roll } from '../roll';
import type { System } from '../system';
import { emit, type World } from '../world';

/** True when an output with wires still holds items: the line behind it is stalled. */
function backedUp(station: Station): boolean {
  for (const outlet of station.outlets.values()) if (outlet.wires.length > 0 && outlet.items.length > 0) return true;
  return false;
}

/**
 * The run: the item that worked in a part with a model comes out as a change whose quality fields
 * are rolled. A ticket becomes a change with the same id; a change worked again is a reroll, and
 * the attempt counts up. The `run` event carries everything the roll was keyed and capped by.
 */
function run(world: World, id: number, model: ModelRow, entry: Station['work'][number]): void {
  const item = world.items.get(entry.item);
  if (!item || item.type === 'release') return;
  const attempt = item.type === 'change' ? item.attempt + 1 : 1;
  const { difficulty } = item;
  const quality = roll(world.seed, model, { item: item.id, attempt, difficulty, effort: entry.effort, clarity: entry.clarity });
  world.items.set(item.id, { id: item.id, type: 'change', quality, difficulty, attempt });
  const data: Record<string, number | string> = {
    id: item.id,
    part: id,
    tier: model.tier,
    attempt,
    difficulty,
    effort: entry.effort,
    clarity: entry.clarity,
  };
  for (const field of QUALITY) data[field] = quality[field];
  emit(world, 'run', data);
}

function finish(world: World, id: number, station: Station): void {
  const { work, row } = station;
  const done = station.outlets.get('done');
  for (let i = 0; i < work.length; ) {
    const entry = work[i]!;
    if (entry.until > world.t) {
      i++;
      continue;
    }
    work.splice(i, 1);
    if (row.model) run(world, id, row.model, entry);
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

function scripted(type: ItemType, settings: Readonly<Record<string, number>>): NewItem {
  const difficulty = settings.difficulty!;
  switch (type) {
    case 'ticket':
      return { type, difficulty };
    case 'change': {
      const quality = Object.fromEntries(QUALITY.map(field => [field, settings[field]!])) as unknown as Quality;
      return { type, difficulty, attempt: 0, quality };
    }
    case 'release':
      return { type };
  }
}

function emitScripted(world: World, id: number, station: Station): void {
  const { settings, row } = station;
  if (station.made >= settings.count! || world.t - station.last < settings.every!) return;
  const type = ITEM_TYPES[settings.item!];
  const port = row.ports.find(p => p.dir === 'out' && p.carries === type);
  if (!type || !port) return;
  makeItem(world, id, port.name, scripted(type, settings));
  station.made += 1;
  station.last = world.t;
}

function start(world: World, id: number, station: Station): void {
  const { row, work, queues } = station;
  while (work.length < row.capacity) {
    const queue = [...queues.values()].find(q => q.items.length > 0);
    if (!queue) return;
    startWork(world, id, station, queue.items.shift()!, ROLL.wiredClarity);
  }
}

export const flow: System<null> = {
  name: 'flow',
  tuning: ROLL,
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
