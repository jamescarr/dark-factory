/**
 * The rules a save was played under: the part rows, the systems and acts with their tuning, and the
 * clock. The revision is a fingerprint of all of them, so changing a row or a tuning number
 * retires saves made before it and nobody bumps a number.
 */
import type { Act } from './act';
import { TIER } from './advice';
import { CLOCK } from './clock';
import { fingerprint } from './draw';
import { HAND } from './hand';
import { DEFECT } from './item';
import { PRICE } from './market';
import { MARKETING, WRITERS } from './marketing';
import { checkRow, type PartRow } from './part';
import type { AnySystem } from './system';

export interface Registries {
  readonly parts: readonly PartRow[];
  readonly systems: readonly AnySystem[];
  readonly acts: readonly Act[];
}

export interface Rules {
  readonly parts: ReadonlyMap<string, PartRow>;
  /** In registry order, which is tick order. */
  readonly systems: readonly AnySystem[];
  readonly acts: ReadonlyMap<string, Act>;
  readonly revision: number;
}

function byName<T>(what: string, items: readonly T[], name: (item: T) => string): Map<string, T> {
  const map = new Map<string, T>();
  for (const item of items) {
    const key = name(item);
    if (map.has(key)) throw new Error(`duplicate ${what} ${key}`);
    map.set(key, item);
  }
  return map;
}

export function makeRules(registries: Registries): Rules {
  const { parts, systems, acts } = registries;
  byName('system', systems, s => s.name);
  parts.forEach(checkRow);
  byName('model tier', parts.flatMap(p => (p.model ? [p.model] : [])), m => m.tier);
  const tiers = new Set(parts.flatMap(p => (p.model ? [p.model.tier] : [])));
  for (const part of parts) {
    for (const tier of part.advises ? TIER.options! : []) if (!tiers.has(tier)) throw new Error(`part ${part.kind}: ${TIER.name} ${tier} is not the model tier of a part`);
  }
  return {
    parts: byName('part', parts, p => p.kind),
    systems,
    acts: byName('act', acts, a => a.name),
    revision: fingerprint(
      JSON.stringify([
        CLOCK,
        HAND,
        DEFECT,
        PRICE,
        MARKETING,
        WRITERS,
        parts,
        systems.map(s => [s.name, s.tuning ?? null]),
        acts.map(a => [a.name, a.tuning ?? null]),
      ]),
    ),
  };
}
