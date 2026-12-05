import type { Command } from './input';
import type { World } from './world';

/** Called once per minute, before the tick. Returns the inputs a player could issue now. */
export type Policy = (world: World) => readonly Command[];

/** A bot is a policy. `start` makes a fresh one for each run. */
export interface Bot {
  readonly name: string;
  start(): Policy;
}
