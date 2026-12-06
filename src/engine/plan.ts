/**
 * Plans. A part that plans takes a large ticket and hands back child tickets that share a plan
 * (see `PartRow.plans`); a part that joins holds the changes of a plan until every piece has
 * arrived and passes them on together (see `PartRow.joins`).
 *
 * A plan can be wrong. Whether it is is a draw keyed by the ticket, against a chance that falls
 * with the planner's reach and rises as the ticket is vaguer. A wrong plan holds the fit of every
 * piece's change below the defect line. A plan also goes stale: each merge that is not one of its
 * own pieces, between the minute it was made and the minute it is joined, takes a step of
 * correctness from every piece. The count of such merges is kept by the `plans` system.
 *
 * A large ticket nobody planned is one long, hard run (see `roll.ts`).
 */
import { draw, drawKey } from './draw';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const PLAN = {
  /** Child tickets a large ticket is split into. */
  pieces: 3,
  /** The chance a plan is wrong for a planner with no reach and a ticket as clear as can be; it falls with reach. */
  error: 1,
  /** The most fit a piece of a wrong plan can have: below the defect line. */
  misfit: 0.4,
  /** Correctness each unrelated merge takes from every piece of a plan. */
  stale: 0.05,
} as const;

const ERROR = drawKey('plan.error');

/** True when the plan for ticket `ticket`, made by a planner that reaches `reach` from a ticket as clear as `clarity`, is wrong. */
export function misplans(seed: number, ticket: number, reach: number, clarity: number): boolean {
  const chance = Math.min(1, PLAN.error * (1 - reach) * (2 - clarity));
  return draw(seed, ERROR, ticket) < chance;
}

/** The state of the `plans` system. */
export interface Plans {
  planned: number;
  children: number;
  errors: number;
  /** Plans that have gone stale: at least one unrelated merge since they were made. */
  stale: number;
  /** Plans made and not yet joined, by plan id, with the merges that were not their own since. */
  readonly open: Map<number, { unrelated: number }>;
}

/** The `plans` system's state, or undefined when the rules have no such system. */
export function plansOf(world: World): Plans | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'plans');
  return index < 0 ? undefined : (world.state[index] as Plans);
}
