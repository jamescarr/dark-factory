/**
 * The hash every draw is built on. A draw's answer depends only on the run's seed and the names
 * and counters it is keyed by, never on the order anything asks in (see `draw.ts`).
 */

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
