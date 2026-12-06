/**
 * Injections: a collected request is untrusted, and some carry a hidden instruction, which is a
 * flag on the request (see `Request`), never text. A ticket made from an injected request, and the
 * change a run makes of it, carry the flag. Each run on such a change has a chance, drawn from the
 * seed, the change and its attempt, of being steered. A steered change that goes live turns into an
 * incident an agent caused, opened by the part whose run it was; while a part that contains is
 * placed it opens already mitigated (see `access.ts`). A request the player added is never injected.
 *
 * Placeholder numbers until the balance bullet.
 */
import { draw, drawKey } from './draw';
import { openCaused } from './incident';
import type { Release } from './item';
import type { World } from './world';

export const INJECTION = {
  /** The chance that a run on an injected change is steered by what it carried. */
  steers: 0.5,
};

const STEERS = drawKey('injection.steers');

/** True when the run `attempt` on injected change `change` is steered. */
export function steers(seed: number, change: number, attempt: number): boolean {
  return draw(seed, STEERS, change, attempt) < INJECTION.steers;
}

/**
 * A release goes live: each of its changes whose run was steered opens an incident caused by the
 * part that ran it. Returns how many landed.
 */
export function land(world: World, release: Release): number {
  let landed = 0;
  for (const change of release.changes) {
    if (change.steered === undefined) continue;
    openCaused(world, change.steered, { injection: true, change: change.id });
    landed += 1;
  }
  return landed;
}
