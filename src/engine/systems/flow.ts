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
 * Each tick runs in three passes over the stations in id order, so no item moves twice in a tick:
 * work finishes into the outputs, outputs push onto their wires, then parts start new work.
 */
import { heldForPlayer, makeItem, startWork, type Outlet, type Station } from '../factory';
import { ITEM_TYPES, QUALITY, newChange, type Change, type ItemType, type NewItem, type Quality } from '../item';
import { look } from '../lens';
import type { ModelRow } from '../part';
import { ROLL, roll } from '../roll';
import type { System } from '../system';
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
  merged: number;
}

/**
 * The run: the item that worked in a part with a model comes out as a change whose quality fields
 * are rolled. A ticket becomes a change with the same id on attempt 1; a change worked again is a
 * reroll on the next attempt, with no report. The `run` event carries everything the roll was
 * keyed and capped by.
 */
function run(world: World, id: number, model: ModelRow, entry: Station['work'][number]): void {
  const item = world.items.get(entry.item);
  if (!item || item.type === 'release') return;
  const attempt = item.type === 'change' ? item.attempt + 1 : 1;
  const { difficulty } = item;
  const quality = roll(world.seed, model, { item: item.id, attempt, difficulty, effort: entry.effort, clarity: entry.clarity });
  world.items.set(item.id, newChange(item.id, quality, difficulty, attempt));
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

/** A gate's verdict on a change: the failure report grows by what this gate caught, and the change is failed. */
function fail(world: World, id: number, station: Station, change: Change, tally: Tally): boolean {
  const { row } = station;
  const seen = look(world.seed, row.lens!, row.catchRates, row.falsePositiveRate, change);
  if (seen.fields.length === 0 && !seen.falsePositive) return false;
  const before = change.report?.attempt === change.attempt ? change.report : null;
  const named = new Set([...(before?.fields ?? []), ...seen.fields]);
  change.report = {
    attempt: change.attempt,
    precision: Math.max(before?.precision ?? 0, row.precision),
    fields: QUALITY.filter(field => named.has(field)),
  };
  if (seen.fields.length > 0 && !before?.fields.length) tally.caught += 1;
  if (seen.falsePositive && !before) tally.falsePositives += 1;
  const data: Record<string, number | string | boolean> = {
    op: 'caught',
    id: change.id,
    part: id,
    attempt: change.attempt,
    precision: change.report.precision,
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
    if (row.model) run(world, id, row.model, entry);
    const item = world.items.get(entry.item);
    const change = item?.type === 'change' ? item : null;
    const failed = change !== null && row.lens !== null && station.outlets.has('failed') && fail(world, id, station, change, tally);
    const port = failed ? 'failed' : 'done';
    station.outlets.get(port)?.items.push(entry.item);
    emit(world, 'item', { op: 'out', id: entry.item, part: id, port });
    if (change && !failed && row.merges && !change.merged) {
      change.merged = true;
      tally.merged += 1;
      emit(world, 'item', { op: 'merged', id: change.id, part: id });
    }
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
      return { type, difficulty, quality };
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

function start(world: World, id: number, station: Station, tally: Tally): void {
  const { row, work, queues } = station;
  while (work.length < row.capacity) {
    const queue = [...queues.values()].find(q => q.items.length > 0);
    if (!queue) return;
    const tokens = startWork(world, id, station, queue.items.shift()!, ROLL.wiredClarity);
    if (row.role === 'gate') tally.gateCost += tokens;
  }
}

export const flow: System<Tally> = {
  name: 'flow',
  tuning: ROLL,
  init: () => ({ caught: 0, falsePositives: 0, gateCost: 0, merged: 0 }),
  tick(world, tally) {
    for (const [id, station] of world.stations) finish(world, id, station, tally);
    for (const [id, station] of world.stations) for (const outlet of station.outlets.values()) push(world, id, outlet);
    for (const [id, station] of world.stations) {
      if (backedUp(station)) continue;
      if (station.row.scripted) emitScripted(world, id, station);
      start(world, id, station, tally);
    }
  },
  readings: (world, tally) => [
    { key: 'held for player', value: `${heldForPlayer(world)} of ${world.items.size}` },
    { key: 'caught', value: tally.caught },
    { key: 'false positives', value: tally.falsePositives },
    { key: 'gate cost', value: tally.gateCost },
    { key: 'merged', value: tally.merged },
  ],
};
