import type { ActArgs } from './input';
import type { World } from './world';

/**
 * A player act. It takes game time: the hand does it, in turn, inside the day's working hours.
 * `accepts` says whether the act can happen. It is asked when the act is issued, when the hand
 * picks it up and when the work is done; an act refused at issue changes nothing and is not saved,
 * one refused later is dropped. `minutes` is the working minutes the act needs, a whole number of
 * at least 1, read when the hand picks it up. `apply` runs when the time is spent, only after
 * `accepts`, and changes the world by emitting events. An act that can run on a waiting thing or
 * on nothing sets `prefersWaiting`: the offers a panel lists try the waiting thing first.
 */
export interface Act {
  readonly name: string;
  readonly tuning?: Readonly<Record<string, number>>;
  readonly prefersWaiting?: boolean;
  accepts(world: World, args: ActArgs): boolean;
  minutes(world: World, args: ActArgs): number;
  apply(world: World, args: ActArgs): void;
}
