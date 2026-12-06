/**
 * What requests are truly worth, as the market keeps it. A feature built from a request carries
 * the request's true value into the market (see `Feature.value` in `market.ts`). That value is
 * hidden truth. It becomes a reading in the `market` group once a sensor that reports the market
 * has been placed for a set number of days in a row after the feature shipped; until then, and without
 * such a sensor, the only sign of it is what users seemed to want when the request arrived.
 */
import type { World } from './world';

/** A feature that was built from a request, from the day it shipped. */
export interface Built {
  /** The request, and the ticket and change made from it, share this number. */
  readonly id: number;
  /** What the request was truly worth, in (0, 1]. */
  readonly value: number;
  /** Days in a row a sensor that reports the market has been placed since the feature shipped. */
  sensed: number;
  /** The minute the value became a reading; null while it is still hidden. */
  revealed: number | null;
}

export interface Worth {
  /** The true value of every request filed so far, by request. */
  readonly asked: Map<number, number>;
  /** The features built from requests, in the order they shipped. */
  readonly built: Built[];
}

export const newWorth = (): Worth => ({ asked: new Map(), built: [] });

/** The market system's `Worth`, or undefined when the rules have no such system. */
export function worthState(world: World): Worth | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'market');
  return index < 0 ? undefined : (world.state[index] as { readonly worth: Worth }).worth;
}
