/**
 * The model market. A model tier is not one row of numbers for the whole run: it has versions, and a
 * worker runs on the one its `version` setting names. Version 1 is the row itself. A `new model`
 * event adds a version that reaches further and bills less, and at a seeded chance one of its quality
 * fields is worse; a `deprecation` event announces that the oldest version in use stops, and from that
 * day a worker still on it runs no more until it is swapped; a `silent update` event shifts a quality
 * field of every version in use and announces nothing (see `systems/models.ts`, which keeps the
 * versions and changes them only on those events).
 *
 * Swapping is changing the `version` setting to a version that is out and has not stopped. A run is
 * rolled at its version's reach and with its version's `shift` added to each field's mean, and bills
 * its version's `price` times the row's tokens. An `eval suite` measures a version on a fixed set of
 * tickets, the same dice every time, so what it reports moves only when a version does.
 */
import type { Station } from './factory';
import { QUALITY, type QualityField } from './item';
import { rolls, type ModelRow, type SettingRow } from './part';
import { REASONS, type Reason } from './reasons';
import { EFFORT, roll } from './roll';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const MARKET = {
  /** Tickets in the eval suite's fixed set, spread evenly over difficulty from 0 to 1. */
  set: 8,
} as const;

/** The setting every worker has: the version of its model tier it runs on. */
export const VERSION: SettingRow = { name: 'version', min: 1, max: 99, step: 1, value: 1 };

export interface Version {
  /** Counts from 1, the row itself. */
  readonly n: number;
  /** The reach this version's runs have, in the units of `ModelRow.reach`. */
  readonly reach: number;
  /** What a run on it bills, as a multiple of the row's tokens. */
  readonly price: number;
  /** Added to the mean of each quality field a run on it rolls. Moved by silent updates. */
  readonly shift: Record<QualityField, number>;
  /** The minute it came out. */
  readonly out: number;
  /** The minute it stops, once announced; null until then. */
  stop: number | null;
  /** True from the minute it stopped. */
  gone: boolean;
  /** What the eval suite's fixed set gives it, once measured; null again when its shift moves. */
  measured: number | null;
}

/** A market event that took effect, for the `model events` line. */
export interface Landed {
  readonly day: number;
  readonly kind: string;
  readonly tier: string;
  readonly version: number;
}

/** The state of the `models` system. */
export interface Models {
  /** The versions of each tier, oldest first, once the first tick has made them. */
  readonly tiers: Map<string, Version[]>;
  readonly landed: Landed[];
  /** Times a worker's `version` setting was changed. */
  swaps: number;
  /** The parts whose `version` setting was changed at least once. */
  readonly swapped: Set<number>;
  /** The changes whose latest run was on a part that had been swapped. */
  readonly changes: Set<number>;
  /** Incidents a defect in such a change opened. */
  after: number;
  /** Tokens the eval suites have billed. */
  billed: number;
}

/** The `models` system's state, or undefined when the rules have no such system (a world with no market has one version of every tier). */
export function modelsOf(world: World): Models | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'models');
  return index < 0 ? undefined : (world.state[index] as Models);
}

/** Version 1 of a tier: the row's own numbers. */
export function fresh(model: ModelRow): Version {
  return { n: 1, reach: model.reach, price: 1, shift: { correctness: 0, fit: 0, operability: 0, maintainability: 0 }, out: 0, stop: null, gone: false, measured: null };
}

/** The model tiers of the workers the rules list that roll changes, weakest first. A part that refines or plans rolls none, so its tier has no market. */
export function tiersOf(world: World): ModelRow[] {
  const tiers: ModelRow[] = [];
  for (const row of world.rules.parts.values()) if (row.role === 'worker' && rolls(row)) tiers.push(row.model);
  return tiers.sort((a, b) => a.reach - b.reach || (a.tier < b.tier ? -1 : 1));
}

/** The versions of a tier that are out, oldest first. */
export function tableFor(world: World, model: ModelRow): readonly Version[] {
  return modelsOf(world)?.tiers.get(model.tier) ?? [fresh(model)];
}

/** The newest version of the table that has not stopped, or null when every one has. */
export function newest(table: readonly Version[]): Version | null {
  for (let i = table.length - 1; i >= 0; i--) if (!table[i]!.gone) return table[i]!;
  return null;
}

/** The version a worker runs on now; null for a part with no version setting. */
export function versionOf(world: World, station: Station): Version | null {
  const at = station.settings[VERSION.name];
  const { model } = station.row;
  if (at === undefined || model === null) return null;
  return tableFor(world, model)[at - 1] ?? null;
}

/** True when the version a worker runs on has stopped: its runs wait until it is swapped. */
export function retired(world: World, station: Station): boolean {
  if (station.row.model === null || station.settings[VERSION.name] === undefined) return false;
  return versionOf(world, station)?.gone ?? false;
}

/** Puts a part just placed on the newest version that has not stopped, when the one it starts on has. */
export function placeVersion(world: World, station: Station): void {
  const { model } = station.row;
  if (model === null || station.settings[VERSION.name] === undefined || !retired(world, station)) return;
  const latest = newest(tableFor(world, model));
  if (latest) station.settings[VERSION.name] = latest.n;
}

/** Why a worker cannot swap to `value`: it is not out, or it has stopped. Null when it can. */
export function versionRefusal(world: World, station: Station, value: number): Reason | null {
  const found = tableFor(world, station.row.model!)[value - 1];
  if (!found) return REASONS.versionNotOut;
  return found.gone ? REASONS.versionRetired : null;
}

/** The item ids the eval suite's fixed set is keyed by, far above any item a run makes. */
const SET = 0x40000000;

/**
 * What the eval suite measures of a version: the mean of the four quality fields over a fixed set of
 * tickets spread over difficulty, rolled at medium effort with a full spec and the same dice every
 * time, so only the version moves it. Held until the version's shift moves.
 */
export function measure(model: ModelRow, version: Version): number {
  if (version.measured !== null) return version.measured;
  const tier = version.reach === model.reach ? model : { ...model, reach: version.reach };
  let sum = 0;
  for (let i = 0; i < MARKET.set; i++) {
    const quality = roll(0, tier, { item: SET + i, attempt: 1, difficulty: (i + 0.5) / MARKET.set, effort: EFFORT.value, clarity: 1, shift: version.shift });
    for (const field of QUALITY) sum += quality[field];
  }
  version.measured = Math.round((sum / (MARKET.set * QUALITY.length)) * 1000) / 1000;
  return version.measured;
}

/** A tier, the version its workers run on now, and the newest version that has not stopped. */
export interface Watched {
  readonly model: ModelRow;
  readonly inForce: Version;
  readonly newest: Version;
}

/**
 * Each tier with the version of its first placed worker (the oldest version that has not stopped when
 * none is placed) and its newest version. A tier whose versions have all stopped is left out.
 */
export function watched(world: World): Watched[] {
  const out: Watched[] = [];
  for (const model of tiersOf(world)) {
    const table = tableFor(world, model);
    const latest = newest(table);
    if (!latest) continue;
    let own: Version | null = null;
    for (const station of world.stations.values()) {
      if (station.row.model?.tier === model.tier) own ??= versionOf(world, station);
    }
    out.push({ model, inForce: own ?? table.find(v => !v.gone)!, newest: latest });
  }
  return out;
}

/**
 * The version a worker should swap to, or null to stay. With `evals` it swaps to the version that
 * measures best, and only if that beats what it runs on; without them it swaps to the newest version,
 * blind. A worker on a version that has stopped always moves.
 */
export function swapTarget(world: World, station: Station, evals: boolean): number | null {
  const { model } = station.row;
  const at = station.settings[VERSION.name];
  if (model === null || at === undefined) return null;
  const table = tableFor(world, model);
  let best: Version | null = null;
  for (const version of table) {
    if (version.gone) continue;
    if (best === null || !evals || measure(model, version) >= measure(model, best)) best = version;
  }
  if (best === null || best.n === at) return null;
  const current = table[at - 1];
  if (current === undefined || current.gone) return best.n;
  return !evals || measure(model, best) > measure(model, current) ? best.n : null;
}
