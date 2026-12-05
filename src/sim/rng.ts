/**
 * Seeded randomness, two kinds.
 *
 * `mulberry32` is a stream, used once to generate a contract.
 *
 * `draw` is counter based: the answer depends only on the item's seed and the question asked
 * (which gate, which attempt, which run), never on the order the simulator happens to ask in.
 * So the same item lies the same way in every factory: a change that hides a major defect from
 * CI hides it whether three workers are running or eight.
 */

export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(h: number, key: number): number {
  let k = Math.imul(key | 0, 0xcc9e2d51);
  k = (k << 15) | (k >>> 17);
  k = Math.imul(k, 0x1b873593);
  h ^= k;
  h = (h << 13) | (h >>> 19);
  return (Math.imul(h, 5) + 0xe6546b64) | 0;
}

/** A 32-bit hash of up to four integers (murmur3 body and finalizer). */
export function hash32(a: number, b = 0, c = 0, d = 0): number {
  let h = mix(mix(mix(mix(0x2545f491, a), b), c), d);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** A number in [0, 1) fixed by an item seed, a purpose and up to two counters. */
export function draw(seed: number, purpose: Purpose, a = 0, b = 0): number {
  return hash32(seed, purpose, a, b) / 4294967296;
}

/** One value per question the simulator asks of an item. Never reuse a value for two questions. */
export const P = {
  Defect: 1,
  Severity: 2,
  Gamed: 3,
  Drift: 4,
  Blind: 5,
  RebaseDefect: 6,
  Checks: 10,
  Ci: 11,
  Review: 12,
  Human: 13,
  Flake: 14,
  ReviewDrift: 15,
  HumanDrift: 16,
  MainCi: 20,
  Mature: 21,
  MatureDelay: 22,
} as const;
export type Purpose = (typeof P)[keyof typeof P];

/** Poisson-distributed count with the given mean, from a stream. */
export function poisson(rand: () => number, mean: number): number {
  const limit = Math.exp(-mean);
  let k = 0;
  let p = rand();
  while (p > limit) {
    k++;
    p *= rand();
  }
  return k;
}

/** Index chosen by weight, from a stream. */
export function pick(rand: () => number, weights: readonly number[]): number {
  let total = 0;
  for (const w of weights) total += w;
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!;
    if (r < 0) return i;
  }
  return weights.length - 1;
}
