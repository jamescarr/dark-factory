/**
 * Support. Users who meet a defect that escaped into production write to support, at a rate of the
 * users production serves times the defects in it: each user owes `perUserPerDefectPerDay`
 * requests a day for each defect that has not been put right. A support request is a numbered
 * record, not an item (those that arrive in one minute are kept as one batch, so a crowd of users
 * costs no more than a handful): it waits for an answer, from the player's act `answer` or from a part whose
 * row `answers`, and every minute it waits counts against reputation (see `systems/reputation.ts`).
 * A seeded share of them are real bugs; answering one files a bug request in the backlog. The
 * player's answer never misfiles; a desk misfiles at its row's rate, scaled by its effort: it files
 * a bug that is not one, or lets a real one go.
 *
 * Placeholder numbers until the balance bullet.
 */
import { draw, drawKey } from './draw';
import type { World } from './world';

export const SUPPORT = {
  /** Requests each user owes each day for each defect still in production. */
  perUserPerDefectPerDay: 0.001,
  /** The share of support requests that are real bugs. */
  real: 0.4,
};

export const REAL = drawKey('support.real');
export const MISFILE = drawKey('support.misfile');

/** A support request that has not been answered. */
export interface Ask {
  readonly id: number;
  /** The minute it arrived. */
  readonly t: number;
  /** Whether it is really a bug. Hidden. */
  readonly real: boolean;
}

/** Requests that arrived in one minute, numbered from `first`. */
export interface Batch {
  first: number;
  count: number;
  readonly t: number;
}

export interface Support {
  /** The number the next request takes. */
  next: number;
  /** Requests owed and not yet arrived, under 1. */
  owed: number;
  /** Requests nobody has taken, oldest first, in batches. */
  readonly queue: Batch[];
  /** Requests in `queue`. */
  queued: number;
  /** What each desk part is answering, by part id, oldest first. */
  readonly working: Map<number, { readonly ask: Ask; readonly until: number }[]>;
  /** Request-minutes spent waiting since the day began. */
  waited: number;
  arrived: number;
  byYou: number;
  byDesk: number;
  /** Bug requests filed by answering. */
  filed: number;
  /** Answers by a desk that filed a bug that is none, or let a real one go. */
  misfiled: number;
  /** Tokens desks drew. */
  tokens: number;
}

export function newSupport(): Support {
  return { next: 1, owed: 0, queue: [], queued: 0, working: new Map(), waited: 0, arrived: 0, byYou: 0, byDesk: 0, filed: 0, misfiled: 0, tokens: 0 };
}

/** The `support` system's state, or undefined when the rules have no such system. */
export function supportOf(world: World): Support | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'support');
  return index < 0 ? undefined : (world.state[index] as Support);
}

/** Requests waiting for an answer: those nobody has taken and those a desk is answering. */
export function waitingOn(state: Support): number {
  let count = state.queued;
  for (const jobs of state.working.values()) count += jobs.length;
  return count;
}

/** True when request `id` is a real bug, drawn from the seed and the request. */
export function isReal(seed: number, id: number): boolean {
  return draw(seed, REAL, id) < SUPPORT.real;
}

/** `count` requests arrive at minute `t`. */
export function enqueue(state: Support, t: number, count: number): void {
  state.queue.push({ first: state.next, count, t });
  state.next += count;
  state.queued += count;
  state.arrived += count;
}

/** The oldest request nobody has taken, taken out of the line; undefined when none waits. */
export function dequeue(state: Support, seed: number): Ask | undefined {
  const batch = state.queue[0];
  if (!batch) return undefined;
  const id = batch.first;
  if (batch.count === 1) state.queue.shift();
  else {
    batch.first += 1;
    batch.count -= 1;
  }
  state.queued -= 1;
  return { id, t: batch.t, real: isReal(seed, id) };
}

/** Puts requests back at the head of the line, in the order given. */
export function requeue(state: Support, asks: readonly Ask[]): void {
  state.queue.unshift(...asks.map(ask => ({ first: ask.id, count: 1, t: ask.t })));
  state.queued += asks.length;
}
