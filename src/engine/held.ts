/**
 * What the player holds, and what a hand can do with it. An item is held when it is on the desk or
 * at an output port nothing is wired to; only a held item can be the subject of an act. Nothing
 * here knows a part's kind: a worker is any part whose row has a model.
 */
import { halted } from './effect';
import { startWork, type Station } from './factory';
import type { ActArgs } from './input';
import type { Item, ItemType } from './item';
import { holding } from './signal';
import type { World } from './world';

/** The line a held item waits in: the desk, or an unwired output's items. Null when it is anywhere else. */
export function lineOf(world: World, id: number): number[] | null {
  if (world.hand.desk.includes(id)) return world.hand.desk;
  for (const station of world.stations.values()) {
    for (const outlet of station.outlets.values()) {
      if (outlet.wires.length === 0 && outlet.items.includes(id)) return outlet.items;
    }
  }
  return null;
}

/** Every held item: the desk first, then each part's unwired outputs, oldest first, parts in the order they were placed. */
export function* held(world: World): Generator<number> {
  yield* world.hand.desk;
  for (const station of world.stations.values()) {
    for (const outlet of station.outlets.values()) if (outlet.wires.length === 0) yield* outlet.items;
  }
}

/** The held item an act names in `args.item`, or null when it names none or the item is not held. */
export function heldItem(world: World, args: ActArgs): Item | null {
  const id = args.item;
  if (typeof id !== 'number' || lineOf(world, id) === null) return null;
  return world.items.get(id) ?? null;
}

/** Takes a held item out of its line. */
export function take(world: World, id: number): void {
  const line = lineOf(world, id)!;
  line.splice(line.indexOf(id), 1);
}

/** The part `args.part` names when it has a model that takes `type`, a free place in work now and no hold on it. */
export function freeWorker(world: World, args: ActArgs, type: ItemType): Station | null {
  const station = typeof args.part === 'number' ? world.stations.get(args.part) : undefined;
  if (!station?.row.model || station.work.length >= station.row.capacity || halted(world, station) || holding(station)) return null;
  return station.row.ports.some(p => p.dir === 'in' && p.carries === type) ? station : null;
}

/** The first part, in the order they were placed, that `freeWorker` accepts for `type`; null when none. */
export function findWorker(world: World, type: ItemType): number | null {
  for (const id of world.stations.keys()) if (freeWorker(world, { part: id }, type)) return id;
  return null;
}

/** Puts the item `args.item` to work on the part `args.part` at once, at `clarity`; the caller has checked both. */
export function launch(world: World, args: ActArgs, clarity: number): void {
  const id = args.item as number;
  const part = args.part as number;
  const station = world.stations.get(part)!;
  take(world, id);
  startWork(world, part, station, id, clarity);
}
