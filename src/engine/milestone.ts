/**
 * A milestone is a level of a count the engine already keeps. Once the count reaches the level the
 * milestone is reached for good, one `milestone` event says so, and the parts whose row names it in
 * `unlock` may be placed. A part with an empty `unlock` is there from the start; the `open` command
 * unlocks every part at once. `systems/milestones.ts` counts and reaches; this file says what a
 * milestone is and what is locked.
 */
import type { PartRow } from './part';
import type { World } from './world';

/** The counts a milestone may name: live releases, incidents opened, changes merged, subscribers, and outside events landed. */
export const COUNTS = ['deploys', 'incidents', 'merges', 'subscribers', 'outside events'] as const;
export type Count = (typeof COUNTS)[number];

export interface MilestoneRow {
  readonly name: string;
  readonly count: Count;
  /** The count at which the milestone is reached. */
  readonly level: number;
  /** For the `outside events` count: the kind of event it counts; empty counts every kind. */
  readonly of?: string;
}

/** What is unlocked in one run: everything once `open`, else the milestones reached, in the order they were reached. */
export interface Unlocks {
  open: boolean;
  readonly reached: string[];
}

export const newUnlocks = (): Unlocks => ({ open: false, reached: [] });

/** Throws when a row cannot be played. Run once for every row when the milestones system is made. */
export function checkMilestone(row: MilestoneRow): void {
  const bad = (why: string): never => {
    throw new Error(`milestone ${row.name}: ${why}`);
  };
  if (!row.name) bad('a milestone has a name');
  if (!COUNTS.includes(row.count)) bad(`${row.count} is not a count the engine keeps`);
  if (!Number.isInteger(row.level) || row.level < 1) bad('the level is a whole number of at least 1');
  if (row.of !== undefined && (row.count !== 'outside events' || row.of === '')) bad('only the outside events count names a kind of event');
}

/** True when the milestone has been reached, or the run is open. The empty name is the start and is always reached. */
export function reached(world: World, name: string): boolean {
  return name === '' || world.unlocks.open || world.unlocks.reached.includes(name);
}

/** True when a part of this kind may be placed now. A kind the rules lack is not unlocked. */
export function unlocked(world: World, kind: string): boolean {
  const row = world.rules.parts.get(kind);
  return row !== undefined && reached(world, row.unlock);
}

/** Why a part may not be placed yet, or null when it may. */
export function whyLocked(world: World, row: PartRow): string | null {
  return reached(world, row.unlock) ? null : `${row.kind} unlocks at ${row.unlock}`;
}

/** The parts a player is offered, as unlocked of all; a scripted part is never offered and is left out of both. */
export function partsUnlocked(world: World): { readonly unlocked: number; readonly of: number } {
  let open = 0;
  let of = 0;
  for (const row of world.rules.parts.values()) {
    if (row.scripted) continue;
    of += 1;
    if (reached(world, row.unlock)) open += 1;
  }
  return { unlocked: open, of };
}
