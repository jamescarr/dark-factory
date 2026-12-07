/**
 * Tank mechanics (see `tank.ts`). The flow asks `pass` before every automated pass; the answer is
 * whether the item may start work, must wait for tokens, or has none left and gives up.
 *
 * Tokens move between tanks and are drained by passes; none is made or lost. At any minute
 * root + reserve + every part's tank + every item's tank + spent = the start + everything funded.
 */
import { saved, sessionFor } from './ceiling';
import { contextFor } from './codebase';
import { burdenFor } from './debt';
import type { Station } from './factory';
import { sizeOf } from './item';
import { REASONS, type Reason } from './reasons';
import { effortOf, terms } from './roll';
import { holding } from './signal';
import { FLOOR, isTank, TANK, TANKS, type ItemTank, type TankName } from './tank';
import { emit, type World } from './world';

/** Why a tank cannot be funded: it must be one that exists and the amount above zero. */
export function fundRefusal(tank: unknown, amount: number): Reason | null {
  if (!isTank(tank)) return REASONS.noSuchTank;
  return Number.isFinite(amount) && amount > 0 ? null : REASONS.amountNotPositive;
}

/** The player funds a tank from cash. The ledger moves the money when it sees the event. The caller has checked `fundRefusal`. */
export function fund(world: World, tank: TankName, amount: number): void {
  world.tanks[tank] += amount;
  if (tank === 'root') world.tanks.filled += amount;
  emit(world, 'tank', { op: 'fund', tank, amount });
}

/** Takes `amount` from the reserve for incident response. Nothing is taken when the reserve holds less. */
export function drawReserve(world: World, amount: number): boolean {
  const { tanks } = world;
  if (!(amount > 0) || tanks.reserve < amount) return false;
  tanks.reserve -= amount;
  tanks.spent += amount;
  return true;
}

/** Takes `amount` from the root for a part that answers support. Nothing is taken when the root holds less. */
export function drawRoot(world: World, amount: number): boolean {
  const { tanks } = world;
  if (!(amount > 0) || tanks.root < amount) return false;
  tanks.root -= amount;
  tanks.spent += amount;
  return true;
}

function setPart(world: World, id: number, level: number): void {
  if (level > 0) world.tanks.parts.set(id, level);
  else world.tanks.parts.delete(id);
}

/** What a part that gauges the root tank sends: 1 while the root holds less than its `floor` share of what it has been filled with, else 0. */
export function gauge(world: World, station: Station): number {
  const floor = station.settings[FLOOR.name] ?? FLOOR.value;
  return world.tanks.root < floor * world.tanks.filled ? 1 : 0;
}

/**
 * Tops every part's tank up to its `tank` setting from the root; what a lowered setting leaves over
 * goes back. A part whose `hold` input reads 1 or more is not topped up: it starts nothing, so it
 * draws nothing from the root.
 */
export function refill(world: World): void {
  const { tanks } = world;
  for (const [id, station] of world.stations) {
    const want = station.settings[TANK.name];
    if (want === undefined) continue;
    const level = tanks.parts.get(id) ?? 0;
    if (level > want) {
      tanks.root += level - want;
      setPart(world, id, want);
    } else if (level < want && tanks.root > 0 && !holding(station)) {
      const take = Math.min(want - level, tanks.root);
      tanks.root -= take;
      setPart(world, id, level + take);
    }
  }
}

export type Verdict = 'paid' | 'wait' | 'gave up';

function newItemTank(world: World, itemId: number): ItemTank {
  const tank: ItemTank = { level: 0, through: new Set(), fills: new Set() };
  world.tanks.items.set(itemId, tank);
  return tank;
}

/**
 * An automated pass of `item` through `station`: it owes the tokens the row bills, and at least
 * `TANKS.pass` when it has been through the part before. `paid` drains them from the item's tank and
 * the item may start work. An item that cannot pay is filled once by each part: a part with a tank
 * pours it in, a part without one draws from the root the first time the item needs tokens at all.
 * When that fill would not cover the pass the item `wait`s, and nothing is taken. An item that has
 * been filled and still cannot pay `gave up`, if the part has a port to give up by for its type; else it waits.
 * `rate` is the multiple of the row's price the run bills (see `gateway.ts`), and `advice` the tokens
 * the advisors wired to the part bill for it on top (see `advice.ts`), with the tokens a context compactor bills for its compactions (see `ceiling.ts`).
 */
export function pass(world: World, id: number, station: Station, itemId: number, rate = 1, advice = 0): Verdict {
  const { tanks } = world;
  const { row } = station;
  let tank = tanks.items.get(itemId);
  const size = sizeOf(world.items.get(itemId));
  const context = contextFor(world, row);
  const burden = burdenFor(world, row);
  const bills = row.account === 'tokens' ? (terms(row, effortOf(station.settings), 0, context, size, burden).tokens - saved(world, station, context, size, burden)) * rate + advice + sessionFor(world, row, size, context).tokens : 0;
  const owed = Math.max(bills, tank?.through.has(id) ? TANKS.pass : 0);
  if ((tank?.level ?? 0) < owed) {
    const own = station.settings[TANK.name] !== undefined;
    if (own ? tank?.fills.has(id) : (tank?.fills.size ?? 0) > 0) {
      const { type } = world.items.get(itemId)!;
      return row.ports.some(p => p.dir === 'out' && p.name === 'gave up' && p.carries === type) ? 'gave up' : 'wait';
    }
    const amount = own ? (tanks.parts.get(id) ?? 0) : Math.min(TANKS.item, tanks.root);
    if ((tank?.level ?? 0) + amount < owed) return 'wait';
    tank ??= newItemTank(world, itemId);
    if (own) tanks.parts.delete(id);
    else tanks.root -= amount;
    tank.level += amount;
    tank.fills.add(id);
  }
  tank ??= newItemTank(world, itemId);
  tank.level -= owed;
  tanks.spent += owed;
  tank.through.add(id);
  return 'paid';
}

/** What is left in an item's tank goes back to the root: the item is done, or held for the player. */
export function release(world: World, itemId: number): void {
  const tank = world.tanks.items.get(itemId);
  if (!tank || tank.level === 0) return;
  world.tanks.root += tank.level;
  tank.level = 0;
}

/** An item that is gone: its tank goes back to the root and its record goes. */
export function forget(world: World, itemId: number): void {
  release(world, itemId);
  world.tanks.items.delete(itemId);
}

/** A part that is gone: its tank goes back to the root. */
export function empty(world: World, id: number): void {
  const level = world.tanks.parts.get(id);
  if (level === undefined) return;
  world.tanks.root += level;
  world.tanks.parts.delete(id);
}

/** A copy of an item has been where the original has, and takes half of what the original has left. */
export function inherit(world: World, of: number, copy: number): void {
  const tank = world.tanks.items.get(of);
  if (!tank) return;
  const half = tank.level / 2;
  tank.level -= half;
  world.tanks.items.set(copy, { level: half, through: new Set(tank.through), fills: new Set(tank.fills) });
}
