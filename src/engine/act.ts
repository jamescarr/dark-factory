import type { ActArgs } from './input';
import type { Reason } from './reasons';
import type { World } from './world';

/**
 * A player act. It takes game time: the hand does it, in turn, inside the day's working hours.
 * `refuses` says why the act cannot happen with these arguments, or null when it can. It is asked
 * when the act is issued, when the hand picks it up and when the work is done; an act refused at
 * issue changes nothing and is not saved, one refused later is dropped, with the reason in the log.
 * `blocked` says why no arguments would do; it is asked only when none do, and an act that can run
 * with no arguments at all leaves it out. `minutes` is the working minutes the act needs, a whole
 * number of at least 1, read when the hand picks it up. `apply` runs when the time is spent, only
 * after `refuses` found nothing, and changes the world by emitting events. An act that can run on
 * a waiting item or on nothing sets `prefersWaiting`: the offers a panel lists try the waiting
 * item first, and never offer it on an incident.
 */
export interface Act {
  readonly name: string;
  readonly tuning?: Readonly<Record<string, number>>;
  readonly prefersWaiting?: boolean;
  refuses(world: World, args: ActArgs): Reason | null;
  blocked?(world: World): Reason;
  minutes(world: World, args: ActArgs): number;
  apply(world: World, args: ActArgs): void;
}
