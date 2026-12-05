/**
 * The world: everything a run is. It changes by systems ticking and by inputs, and by nothing
 * else. The clock, the money and the log live here; each system's own state sits beside them.
 */
import { EventLog, type EventData } from './log';
import type { Rules } from './rules';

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
  readonly log: EventLog;
  /** Running totals of the cost and revenue events. */
  readonly money: { cost: number; revenue: number };
  /** One entry per system, in registry order. */
  readonly state: unknown[];
  /** Why the run ended, or null while it runs. An ended world no longer ticks and refuses inputs. */
  ended: string | null;
}

export function newWorld(rules: Rules, seed: number): World {
  if (!Number.isInteger(seed)) throw new RangeError(`seed must be an integer, got ${seed}`);
  return {
    rules,
    seed,
    t: 0,
    parts: new Map(),
    nextPartId: 1,
    log: new EventLog(),
    money: { cost: 0, revenue: 0 },
    state: rules.systems.map(s => s.init()),
    ended: null,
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

/** One game minute: every system in registry order, then the clock. An ended world does not move. */
export function step(world: World): void {
  if (world.ended !== null) return;
  const { systems } = world.rules;
  for (let i = 0; i < systems.length && world.ended === null; i++) systems[i]!.tick?.(world, world.state[i]);
  world.t += 1;
}
