/**
 * The context ceiling. A run carries the codebase, and a ticket brings its own context on top of it
 * (more for a bigger ticket, see `CEILING`). Past the ceiling of its worker's model a run loses
 * quality steeply (see `roll.ts`). Two parts cure that, each at its own price:
 *
 * - a part that keeps `notes` runs a medium or large ticket as several sessions that hand off, as many
 *   as the ticket's work multiple: each session carries only its share of what lies above an empty
 *   codebase, and the notes; the whole run takes `minutes` longer for every handoff;
 * - a part that `compacts` lets a run go past the ceiling: it is compacted down to it as many times as
 *   it needs, and each compaction bills tokens and drops a seeded share of the change's correctness.
 *
 * Context that has not changed since the part's last run bills `cache` less of what the context
 * beyond an empty codebase costs. A knowledge update (the act, or a doc gardener's change) removes
 * that discount for `cold` minutes.
 *
 * Nothing here names a part kind: the rows say what a part does.
 */
import { CLOCK } from './clock';
import { CODEBASE, contextFor } from './codebase';
import type { Station } from './factory';
import type { Size } from './item';
import { updatedAt } from './knowledge';
import type { PartRow } from './part';
import { effortOf, terms, workOf } from './roll';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const CEILING = {
  /** What a ticket of each size adds to the context of a run on it, in the units of the codebase's `base`. */
  small: 0,
  medium: 30,
  large: 80,
  /** The share of the tokens a context beyond an empty codebase costs that a context unchanged since the last run saves. */
  cache: 0.5,
  /** Minutes after a knowledge update during which no run is cached: one day. */
  cold: CLOCK.minutesPerDay,
} as const;

/** What a run on one ticket comes to once the ceiling is counted. */
export interface Session {
  /** How many sessions the run was split into; 1 for a run that was not. */
  readonly sessions: number;
  /** The context the run rolls against its model's ceiling: the most it carried in one session, or the ceiling itself once compacted. */
  readonly context: number;
  /** True when the run carried more than the ceiling before any compaction. */
  readonly past: boolean;
  readonly compactions: number;
  /** The most of its correctness one compaction may drop. */
  readonly loss: number;
  /** Tokens the compactions bill, and the kind of part they bill. */
  readonly tokens: number;
  readonly by: string;
  /** How many times the minutes of the run its handoffs make them. */
  readonly minutes: number;
}

/** A run the ceiling does not touch: one session, nothing past, nothing compacted. */
export const ALONE: Session = { sessions: 1, context: 0, past: false, compactions: 0, loss: 0, tokens: 0, by: '', minutes: 1 };

/** The placed parts, in the order they were placed, that keep notes and that compact. Null when none is placed. */
function placed(world: World, key: 'notes' | 'compacts'): PartRow | null {
  for (const station of world.stations.values()) if (station.row[key]) return station.row;
  return null;
}

/**
 * What a run on a ticket of this `size` comes to when the codebase and the knowledge give it
 * `context`, against a model whose ceiling is `ceiling`, with the rows of the parts that keep notes
 * and that compact, either of which may be null.
 */
export function sessionOf(context: number, ceiling: number, size: Size, notes: PartRow | null, compacts: PartRow | null): Session {
  const sessions = notes ? workOf(size) : 1;
  const whole = context + CEILING[size];
  const carried = sessions > 1 ? CODEBASE.base + (whole - CODEBASE.base) / sessions + notes!.notes!.context : whole;
  const past = carried > ceiling;
  const compactions = past && compacts ? Math.ceil(carried / ceiling) - 1 : 0;
  return {
    sessions,
    context: compactions > 0 ? ceiling : carried,
    past,
    compactions,
    loss: compacts?.compacts!.loss ?? 0,
    tokens: compactions * (compacts?.compacts!.tokens ?? 0),
    by: compacts?.kind ?? '',
    minutes: notes && sessions > 1 ? 1 + notes.notes!.minutes * (sessions - 1) : 1,
  };
}

/** What a run on this row, on a ticket of this size, would come to now; `context` is what `contextFor` gives the row. A row without a model is not touched. A planner works no ticket, so it carries none of one's context. */
export function sessionFor(world: World, row: PartRow, size: Size, context = contextFor(world, row)): Session {
  if (!row.model) return ALONE;
  return sessionOf(context, row.model.context, row.plans ? 'small' : size, placed(world, 'notes'), placed(world, 'compacts'));
}

/** True while a knowledge update has taken the cache away. */
export function cold(world: World): boolean {
  const at = updatedAt(world);
  return at !== null && world.t < at + CEILING.cold;
}

/**
 * The tokens a run on this part saves now because its context has not changed since the part's last
 * run: `cache` of what the context beyond an empty codebase costs. Nothing for a part without a model,
 * a first run, a changed context, or while the cache is cold.
 */
export function saved(world: World, station: Station, context: number, size: Size, burden: number): number {
  const { row } = station;
  if (!row.model || station.lastContext !== context || cold(world)) return 0;
  const effort = effortOf(station.settings);
  return CEILING.cache * (terms(row, effort, 0, context, size, burden).tokens - terms(row, effort, 0, CODEBASE.base, size, burden).tokens);
}
