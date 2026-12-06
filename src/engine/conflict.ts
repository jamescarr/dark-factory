/**
 * Conflicts: two changes in work at once may collide. A run that finishes while other runs are in
 * work conflicts at a chance that rises with the square of how many others are in flight and falls
 * with `modules`, a stock: the pieces the codebase is split into. A conflict is hidden truth, a flag
 * on the change; the change carries a correctness defect. A gate that catches the defect bounces the
 * change to rework, and one that does not lets it merge with the defect. A `merge queue` tests each
 * change against what is ahead of it and is sure to catch a conflict (see `lens.ts`). Debt work may
 * carry a `modules` setting: when such a change merges the codebase has that many more modules.
 *
 * The stock is state of the `conflicts` system, changed only by the events it sees and read only
 * through its readings.
 */
import { draw, drawKey } from './draw';
import { rolls } from './part';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const CONFLICT = {
  /** The chance a run conflicts, for each square of the other runs in flight, over one module. */
  rate: 0.004,
  /** The most that chance can reach. */
  most: 0.9,
  /** The correctness a conflicting change is left with; below the line where a quality field is a defect. */
  correctness: 0.3,
  /** The modules of a codebase nobody has split. */
  modules: 1,
  /** The most modules one piece of debt work adds. */
  split: 4,
} as const;

/** The state of the `conflicts` system. */
export interface Conflicts {
  /** The pieces the codebase is split into; at least 1. */
  modules: number;
  /** Conflicts a gate caught, counted once for each attempt. */
  caught: number;
  /** Conflicting changes that are merged now. Hidden truth. */
  merged: number;
}

/** The chance that a run conflicts when `others` more runs are in work and the codebase has `modules` modules. */
export function conflictChance(others: number, modules: number): number {
  return Math.min(CONFLICT.most, (CONFLICT.rate * others * others) / modules);
}

const CLASH = drawKey('conflict');

/**
 * True when attempt `attempt` of change `id` conflicts, at `chance`. The draw is fixed by the seed, the
 * change and the attempt alone, so a chance that falls (more modules, fewer runs in flight) only takes conflicts away.
 */
export function clashes(seed: number, id: number, attempt: number, chance: number): boolean {
  return draw(seed, CLASH, id, attempt) < chance;
}

/** True when `modules` is a whole number of modules one piece of work may add, from 1 to `CONFLICT.split`. */
export function isModules(modules: unknown): modules is number {
  return typeof modules === 'number' && Number.isInteger(modules) && modules >= 1 && modules <= CONFLICT.split;
}

/** The `conflicts` system's state, or undefined when the rules have no such system. */
export function conflictsOf(world: World): Conflicts | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'conflicts');
  return index < 0 ? undefined : (world.state[index] as Conflicts);
}

/** The runs in work now, in every part that rolls changes; a gate's rounds after its first look count, its first look does not. */
function inFlight(world: World): number {
  let runs = 0;
  for (const { row, work } of world.stations.values()) {
    if (!rolls(row)) continue;
    for (const entry of work) if (row.role !== 'gate' || entry.round > 1) runs += 1;
  }
  return runs;
}

/**
 * The chance that a run finishing now conflicts: the other runs in work against the modules the codebase
 * has. The flow reads it once before any run of the tick finishes, so what merges in the tick and the
 * order the parts finish in change nothing.
 */
export function crowding(world: World): number {
  return conflictChance(Math.max(0, inFlight(world) - 1), conflictsOf(world)?.modules ?? CONFLICT.modules);
}
