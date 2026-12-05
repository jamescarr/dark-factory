import type { Reading } from './readings';
import type { World } from './world';

/**
 * A system runs once per tick, in registry order, on the world. It keeps its own state, made by
 * `init` for each run, and changes the world only by emitting events. `tuning` holds its numbers
 * and is part of the save revision.
 */
export interface System<S = unknown> {
  readonly name: string;
  readonly tuning?: Readonly<Record<string, number>>;
  init(): S;
  tick?(world: World, state: S): void;
  readings?(world: World, state: S): readonly Reading[];
}

// A registry holds systems with different state types.
export type AnySystem = System<any>;
