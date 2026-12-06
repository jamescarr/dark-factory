/**
 * What requests are truly worth, as the market keeps it. A feature built from a request carries
 * the request's value into the market (see `Feature.value` in `market.ts`), less what waiting took
 * off it. The true value, as it was the day the request arrived, is hidden truth. It becomes a
 * reading in the `market` group once a sensor that reports the market has been placed for a set
 * number of days in a row after the feature shipped; until then, and without such a sensor, the
 * only sign of it is what users seemed to want when the request arrived.
 */
import type { World } from './world';

/** A request as it was filed: its true value, and what a player saw of it, so a feature built from it can be named later. */
export interface Asked {
  /** What the request was truly worth, in (0, 1]: as it was filed, or what is left of it once a competitor has shipped what it asked for. */
  readonly value: number;
  readonly kind: string;
  /** `hand` for the player's own idea, else the kind of part that collected it. */
  readonly source: string;
  /** How much users seemed to want it, in [0, 1]. */
  readonly wanted: number;
  /** The day it arrived. */
  readonly arrived: number;
}

/** A feature that was built from a request, from the day it shipped. */
export interface Built {
  /** The request, and the ticket and change made from it, share this number. */
  readonly id: number;
  /** What the request was truly worth when it arrived, in (0, 1]; what waiting and time took off is not in it. */
  readonly value: number;
  /** What the request looked like when it arrived. */
  readonly of: Asked;
  /** Days in a row a sensor that reports the market has been placed since the feature shipped. */
  sensed: number;
  /** The minute the value became a reading; null while it is still hidden. */
  revealed: number | null;
}

export interface Worth {
  /** What every request filed so far was, as it was filed, by request. */
  readonly asked: Map<number, Asked>;
  /** The features built from requests, in the order they shipped. */
  readonly built: Built[];
}

export const newWorth = (): Worth => ({ asked: new Map(), built: [] });

/** The market system's `Worth`, or undefined when the rules have no such system. */
export function worthState(world: World): Worth | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'market');
  return index < 0 ? undefined : (world.state[index] as { readonly worth: Worth }).worth;
}
