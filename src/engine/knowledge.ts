/**
 * Knowledge, a stock: while a part that `knows` is placed, every run it could help begins with
 * better context. How much better depends on how fresh the knowledge is. Freshness starts at 1 and
 * loses `perMerge` for every change that merges while the part is placed, down to 0. At or above the
 * level in the part's row (`stale`) the knowledge lifts the fit of every field a run rolls, most when
 * fresh; below it, it drags fit down, most when it is empty, so a run does worse than with no
 * knowledge at all. The part also loads every run with more context, so each run bills more tokens and
 * takes more minutes. The act `update knowledge` restores freshness to 1, and so does a change a doc
 * gardener wrote, as soon as it merges. The stock is state of the `knowledge` system, changed only by
 * the events it sees and read only through its readings.
 */
import type { PartRow } from './part';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const KNOWLEDGE = {
  /** What each change that merges takes off the freshness. */
  perMerge: 0.001,
  /** What the part adds to the context of every run, in the units of the codebase's `base`. */
  context: 20,
  /** Freshness is kept in this many parts, so it reads and sums exactly. */
  steps: 1000,
} as const;

/** The state of the `knowledge` system. */
export interface Knowledge {
  /** The changes that merged since the knowledge was last restored, while a part that knows was placed. */
  merges: number;
  /** The minute the knowledge was last brought up to date, by the act or by a gardener's change; null before then. */
  updated: number | null;
}

/** How fresh the knowledge is after this many merges: 1 when new, never below 0. */
export function freshnessOf(merges: number): number {
  return Math.max(0, Math.round((1 - merges * KNOWLEDGE.perMerge) * KNOWLEDGE.steps) / KNOWLEDGE.steps);
}

/**
 * What knowledge of this freshness adds to the mean of a run's fit, for a part whose row says `stale`,
 * `lift` and `harm`: `lift` when fresh, falling in a straight line to nothing at `stale`, and on
 * down to minus `harm` when empty.
 */
export function aidOf(freshness: number, knows: NonNullable<PartRow['knows']>): number {
  const { stale, lift, harm } = knows;
  return freshness >= stale ? (lift * (freshness - stale)) / (1 - stale) : (harm * (freshness - stale)) / stale;
}

/** The `knowledge` system's state, or undefined when the rules have no such system. */
export function knowledgeOf(world: World): Knowledge | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'knowledge');
  return index < 0 ? undefined : (world.state[index] as Knowledge);
}

/** The minute the knowledge was last brought up to date; null when never, or when the rules keep none. */
export function updatedAt(world: World): number | null {
  return knowledgeOf(world)?.updated ?? null;
}

/** The row of the first placed part that knows, in the order they were placed; null when none is placed. */
export function knowsOf(world: World): NonNullable<PartRow['knows']> | null {
  for (const station of world.stations.values()) if (station.row.knows) return station.row.knows;
  return null;
}

/** How fresh the knowledge is now; 1 when the rules keep none. */
export function freshness(world: World): number {
  return freshnessOf(knowledgeOf(world)?.merges ?? 0);
}

/** What the knowledge adds to the fit of a run rolled now; 0 while no part that knows is placed. */
export function aidFor(world: World): number {
  const knows = knowsOf(world);
  return knows ? aidOf(freshness(world), knows) : 0;
}

/** The context a part that knows adds to a run on this row now. A row without a model carries none. */
export function knowledgeContext(world: World, row: PartRow): number {
  return row.model && knowsOf(world) ? KNOWLEDGE.context : 0;
}
