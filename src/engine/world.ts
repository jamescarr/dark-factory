/**
 * The world: everything a run is. It changes by systems ticking and by inputs, and by nothing
 * else. The clock, the money and the log live here; each system's own state sits beside them.
 */
import type { Station, Tap, Wire } from './factory';
import type { Item, QualityField } from './item';
import { work, newHand, type Hand } from './hand';
import { EventLog, type EventData } from './log';
import { newUnlocks, type Unlocks } from './milestone';
import { PRICE } from './market';
import { newMarketing, type Marketing } from './marketing';
import { newOutside, type Outside } from './outside';
import { newProduction, type Production } from './production';
import type { Rules } from './rules';
import { newTanks, type Tanks } from './tank';

export interface PlacedPart {
  readonly id: number;
  readonly kind: string;
  x: number;
  y: number;
}

export interface World {
  readonly rules: Rules;
  readonly seed: number;
  /** The minute now. A tick runs the minute and then advances it. */
  t: number;
  readonly parts: Map<number, PlacedPart>;
  nextPartId: number;
  /** A station for every placed part, by the part's id. */
  readonly stations: Map<number, Station>;
  readonly wires: Map<number, Wire>;
  nextWireId: number;
  /** Taps by id: each reads a part or a wire onto a signal input port. */
  readonly taps: Map<number, Tap>;
  nextTapId: number;
  /** Every item alive: on the desk, in a queue, in work or at an output. */
  readonly items: Map<number, Item>;
  nextItemId: number;
  /** The player's hands: the queue of acts and the day's working hours. */
  readonly hand: Hand;
  readonly log: EventLog;
  /** What runs for the users: latent defects and open incidents. */
  readonly production: Production;
  /** What the outside events do: the effects in force and the totals the readings show. */
  readonly outside: Outside;
  /** Which parts may be placed: what the milestones reached unlock, or everything once the run is open. */
  readonly unlocks: Unlocks;
  /** Defect classes that have a permanent check, in the order the checks were written. */
  readonly permanent: Set<QualityField>;
  /** Running totals of the cost and revenue events. `tokens` is the cost on the tokens account, paid by a credit or cash. */
  readonly money: { cost: number; revenue: number; tokens: number };
  /** The token tanks: the root and the reserve, the parts' and the items' beneath them. */
  readonly tanks: Tanks;
  /** What one subscription costs per month; the player's `price` input changes it. */
  price: number;
  /** What the player spends on marketing a month and the tier that writes it; the player's inputs change them. */
  readonly marketing: Marketing;
  /** One entry per system, in registry order. */
  readonly state: unknown[];
  /** Why the run ended, or null while it runs. An ended world no longer ticks and refuses inputs. */
  ended: string | null;
  /** True once the run has taken a command other than a `start`: its first move. A `start` is taken only before it. */
  moved: boolean;
}

export function newWorld(rules: Rules, seed: number): World {
  if (!Number.isInteger(seed)) throw new RangeError(`seed must be an integer, got ${seed}`);
  return {
    rules,
    seed,
    t: 0,
    parts: new Map(),
    nextPartId: 1,
    stations: new Map(),
    wires: new Map(),
    nextWireId: 1,
    taps: new Map(),
    nextTapId: 1,
    items: new Map(),
    nextItemId: 1,
    hand: newHand(),
    log: new EventLog(),
    production: newProduction(),
    outside: newOutside(),
    unlocks: newUnlocks(),
    permanent: new Set(),
    money: { cost: 0, revenue: 0, tokens: 0 },
    tanks: newTanks(),
    price: PRICE.value,
    marketing: newMarketing(),
    state: rules.systems.map(s => s.init()),
    ended: null,
    moved: false,
  };
}

/** Appends to the log, then lets every system see the event, in registry order. */
export function emit(world: World, kind: string, data: EventData): void {
  const event = { t: world.t, kind, data };
  world.log.append(event);
  const { systems } = world.rules;
  for (let i = 0; i < systems.length; i++) systems[i]!.on?.(world, world.state[i], event);
}

/** Ends the run. The first reason stands. */
export function end(world: World, reason: string): void {
  if (world.ended !== null) return;
  world.ended = reason;
  emit(world, 'end', { reason });
}

/** One game minute: the hand, every system in registry order, then the clock. An ended world does not move. */
export function step(world: World): void {
  if (world.ended !== null) return;
  work(world);
  const { systems } = world.rules;
  for (let i = 0; i < systems.length && world.ended === null; i++) systems[i]!.tick?.(world, world.state[i]);
  world.t += 1;
}
