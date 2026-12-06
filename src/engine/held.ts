/**
 * What the player holds, and what a hand can do with it. An item is held when it is on the desk or
 * at an output port nothing is wired to; only a held item can be the subject of an act. Nothing
 * here knows a part's kind: a worker is any part whose row says it is one.
 */
import { startWork } from './factory';
import { halted } from './gateway';
import { retired } from './versions';
import type { ActArgs } from './input';
import type { Item, ItemType } from './item';
import { holding } from './signal';
import { REASONS, type Reason } from './reasons';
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

/** Why `args.item` names no held item: it names none, or the item is not held. Null when it names one. */
export function heldRefusal(world: World, args: ActArgs): Reason | null {
  if (typeof args.item !== 'number') return REASONS.noItemNamed;
  return heldItem(world, args) === null ? REASONS.notHeld : null;
}

/** Takes a held item out of its line. */
export function take(world: World, id: number): void {
  const line = lineOf(world, id)!;
  line.splice(line.indexOf(id), 1);
}

/** Why `args.part` names no part that can start work on `type` now: it needs to be a worker that takes `type`, a free place, a provider that is up and no signal holding it. */
export function workerRefusal(world: World, args: ActArgs, type: ItemType): Reason | null {
  if (typeof args.part !== 'number') return REASONS.noPartNamed;
  const station = world.stations.get(args.part);
  if (!station) return REASONS.noSuchPart;
  if (station.row.role !== 'worker') return REASONS.notAWorker;
  if (!station.row.ports.some(p => p.dir === 'in' && p.carries === type)) return REASONS.noSuchWork;
  if (station.work.length >= station.row.capacity) return REASONS.workerBusy;
  if (retired(world, station)) return REASONS.versionRetired;
  if (halted(world, station)) return REASONS.providerOut;
  return holding(station) ? REASONS.heldBySignal : null;
}

/** The first part, in the order they were placed, that `workerRefusal` has nothing to say of for `type`; null when none. */
export function findWorker(world: World, type: ItemType): number | null {
  for (const id of world.stations.keys()) if (workerRefusal(world, { part: id }, type) === null) return id;
  return null;
}

/** Why no part at all can start work on `type` now. Only asked when `findWorker` finds none. */
export function noWorkerReason(world: World, type: ItemType): Reason {
  for (const station of world.stations.values()) if (station.row.role === 'worker' && station.row.ports.some(p => p.dir === 'in' && p.carries === type)) return REASONS.noFreeWorker;
  return REASONS.noWorkerPlaced;
}

/** Puts the item `args.item` to work on the part `args.part` at once, at `clarity`; the caller has checked both. */
export function launch(world: World, args: ActArgs, clarity: number): void {
  const id = args.item as number;
  const part = args.part as number;
  const station = world.stations.get(part)!;
  take(world, id);
  startWork(world, part, station, id, clarity);
}
