/**
 * Production access. A part whose row `responds` has a `production access` setting: `none`, `read`
 * or `write`. More access cuts the time it takes to diagnose and to mitigate an incident, and with
 * `write` each stage it starts has a chance of causing a new incident of its own, counted apart
 * (see `systems/response.ts`). A part whose row `contains` is a sandbox: while it is placed, an
 * incident an agent caused opens already mitigated, so it takes production down for no minute and
 * costs no reputation.
 *
 * Placeholder numbers until the balance bullet.
 */
import type { Stage } from './production';
import type { Station } from './factory';
import type { SettingRow } from './part';
import type { World } from './world';

export const ACCESS: SettingRow = { name: 'production access', min: 0, max: 2, step: 1, value: 0, options: ['none', 'read', 'write'] };

/** The index of `write` in the setting's options. */
const WRITE = ACCESS.options!.indexOf('write');

export const PRODUCTION_ACCESS = {
  /** The share of a diagnose or mitigate stage's time left at `none`, `read` and `write`. */
  cut: [1, 0.7, 0.35] as readonly number[],
  /** The chance that each stage a part with `write` access starts causes a new incident. */
  causes: 0.1,
};

/** `PRODUCTION_ACCESS` as one flat table of numbers, for the save revision. */
export const ACCESS_TUNING: Readonly<Record<string, number>> = {
  ...Object.fromEntries(PRODUCTION_ACCESS.cut.map((share, level) => [`cut.${ACCESS.options![level]}`, share])),
  causes: PRODUCTION_ACCESS.causes,
};

/** The stages access makes quicker. */
const CUT: readonly Stage[] = ['diagnose', 'mitigate'];

function levelOf(station: Station): number {
  return station.settings[ACCESS.name] ?? ACCESS.value;
}

/** The share of `stage`'s time a part is left with, given the access it holds. */
export function accessCut(station: Station, stage: Stage): number {
  return CUT.includes(stage) ? (PRODUCTION_ACCESS.cut[levelOf(station)] ?? 1) : 1;
}

/** True when the part may change production, and so may cause an incident. */
export function writes(station: Station): boolean {
  return levelOf(station) === WRITE;
}

/** True while a placed part contains what agents break. */
export function contained(world: World): boolean {
  for (const station of world.stations.values()) if (station.row.contains) return true;
  return false;
}
