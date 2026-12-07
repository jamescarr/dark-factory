/**
 * The codebase, a stock: its size grows with every change that merges, by the size of the ticket
 * the change came from. A run's context is a function of that size. A run on a worker with a
 * model bills tokens and takes minutes in proportion to its context, and its quality falls once
 * the context passes the ceiling of the model's row (see `roll.ts`). The stock is state of the
 * `codebase` system, changed only by the events it sees and read only through its readings.
 */
import { knowledgeContext } from './knowledge';
import type { PartRow } from './part';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const CODEBASE = {
  /** What a merged change adds to the codebase's size, by the size of its ticket. */
  small: 1,
  medium: 3,
  large: 9,
  /** The context of a run on an empty codebase. */
  base: 100,
  /** What each point of codebase size adds to a run's context. */
  perSize: 0.05,
  /** A run's price steps up in this many parts of the price on an empty codebase, so sums of tokens stay exact. */
  steps: 16,
  /** What a run's mean quality loses for each whole ceiling of context it carries past the model's ceiling. */
  fall: 1.5,
} as const;

/** The state of the `codebase` system. */
export interface Codebase {
  size: number;
  /** Tokens billed for runs begun in each calendar month, and the runs. */
  tokens: number[];
  runs: number[];
}

/** The context of a run begun when the codebase has this size. */
export function contextOf(size: number): number {
  return CODEBASE.base + CODEBASE.perSize * size;
}

/** How many times the price of a run on an empty codebase a run with this context costs, in tokens and in minutes, in steps of `1 / CODEBASE.steps`. */
export function loadOf(context: number): number {
  return Math.round((context / CODEBASE.base) * CODEBASE.steps) / CODEBASE.steps;
}

/** How far a context is past a model's ceiling, in ceilings; 0 up to the ceiling. */
export function overrun(context: number, ceiling: number): number {
  return Math.max(0, context / ceiling - 1);
}

/** The `codebase` system's state, or undefined when the rules have no such system. */
export function codebaseOf(world: World): Codebase | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'codebase');
  return index < 0 ? undefined : (world.state[index] as Codebase);
}

/** The context a run on this row would start with now, with what a knowledge base adds (see `knowledge.ts`). A row without a model carries none. */
export function contextFor(world: World, row: PartRow): number {
  return row.model ? contextOf(codebaseOf(world)?.size ?? 0) + knowledgeContext(world, row) : 0;
}
