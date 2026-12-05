/**
 * Name-keyed draws on `src/sim/rng.ts`. A draw is fixed by the run's seed, a name, and what the
 * draw is about (item, attempt, lens, day). Nothing else goes in, so no draw depends on call order
 * or on which other systems are registered.
 *
 *   const FLAKE = drawKey('ci.flake');
 *   draw(world.seed, FLAKE, itemId, attempt);
 */
import { hash32 } from '../sim/rng';

declare const keyBrand: unique symbol;
/** A draw name, hashed once. Make one per question a module asks, at module level. */
export type DrawKey = number & { readonly [keyBrand]: true };

/** A 32-bit hash of text, chained from `h`. */
export function fingerprint(text: string, h = 0): number {
  for (let i = 0; i < text.length; i++) h = hash32(h, text.charCodeAt(i));
  return h;
}

export function drawKey(name: string): DrawKey {
  return fingerprint(name) as DrawKey;
}

/** A number in [0, 1) fixed by the seed, the name and up to four integers. */
export function draw(seed: number, key: DrawKey, a = 0, b = 0, c = 0, d = 0): number {
  return hash32(hash32(seed, key, a, b), c, d) / 4294967296;
}
