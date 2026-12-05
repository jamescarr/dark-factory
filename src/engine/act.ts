import type { ActArgs } from './input';
import type { World } from './world';

/**
 * A player act. `accepts` says whether the act can happen now; a refused act changes nothing and
 * is not saved. `apply` runs only after `accepts`, and changes the world by emitting events.
 */
export interface Act {
  readonly name: string;
  readonly tuning?: Readonly<Record<string, number>>;
  accepts(world: World, args: ActArgs): boolean;
  apply(world: World, args: ActArgs): void;
}
