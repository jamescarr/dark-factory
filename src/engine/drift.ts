/**
 * Drift: a check a run removed instead of fixing the fault weakens the gate it came from, for good.
 * Each removed check on a lens takes one step off every catch rate of that lens: the rates keep
 * `1 - step` of what they were. The step is a share of what is left, so a rate never reaches
 * below 0 and the first removals cost the most. The nominal figure of a suite, which is what its
 * rows and scenarios say, never moves; the real one is the nominal one worn by the checks removed.
 */
import { QUALITY, type Quality, type QualityField } from './item';
import type { World } from './world';

export const DRIFT = {
  /** The share of each catch rate one removed check takes off. */
  step: 0.02,
};

/** What the `suite` system keeps: how many checks have been removed from each lens. */
export interface SuiteState {
  readonly removed: Map<string, number>;
}

/** The `suite` system's state, or undefined when the rules have no such system (a world with no suite system never drifts). */
export function suiteState(world: World): SuiteState | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'suite');
  return index < 0 ? undefined : (world.state[index] as SuiteState);
}

/** Checks removed from `lens` so far. */
export function removedFrom(world: World, lens: string): number {
  return suiteState(world)?.removed.get(lens) ?? 0;
}

/** `rates` after `removed` checks have been removed from their lens. */
export function worn(rates: Quality, removed: number): Quality {
  if (removed === 0) return rates;
  const kept = Math.pow(1 - DRIFT.step, removed);
  const out = {} as Record<QualityField, number>;
  for (const field of QUALITY) out[field] = rates[field] * kept;
  return out;
}

/** One figure for a lens's catch rates: their mean over the four quality fields, in [0, 1]. */
export function average(rates: Quality): number {
  let sum = 0;
  for (const field of QUALITY) sum += rates[field];
  return sum / QUALITY.length;
}
