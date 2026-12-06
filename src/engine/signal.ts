/**
 * Signals. A signal wire carries one number and keeps it until it changes. A signal input port
 * reads the largest number on the wires and taps that feed it (see `settle` in `factory.ts`), and
 * reads nothing at all while nothing feeds it.
 *
 *   hold        a signal input a part that takes work may list: while it reads 1 or more the part
 *               starts no new work. What is in work finishes; its queues fill and hold work upstream.
 *   level, test the settings of a part that compares: its output is 1 while its input passes the
 *               test against the level, else 0. With nothing wired to its input it sends 0.
 *   scale       a signal input a part that serves may list: while it reads 1 or more the part's
 *               headroom is multiplied by its row's factor, for a bill (see `systems/headroom.ts`).
 *   level, cooldown  the settings of a part that autoscales: its output is 1 from the minute its
 *               input reaches the level until `cooldown` minutes after the input falls under it.
 *               With nothing wired to its input it sends 0 (after any cooldown still running).
 *
 *   trigger     a signal input a part that rolls back may list: while it reads 1 or more the part ends
 *               the mitigate stage of the incidents a release opened, at once and with no hand (see
 *               `systems/response.ts`).
 *
 * Placeholder numbers until the balance bullet.
 */
import type { PortRow, SettingRow } from './part';
import type { Station } from './factory';

export const HOLD: PortRow = { name: 'hold', dir: 'in', carries: 'signal', queue: 1 };

export const LEVEL: SettingRow = { name: 'level', min: 0, max: 100000, step: 1, value: 1 };

export const TEST: SettingRow = { name: 'test', min: 0, max: 1, step: 1, value: 0, options: ['at least', 'below'] };

export const TRIGGER: PortRow = { name: 'trigger', dir: 'in', carries: 'signal', queue: 1 };

export const SCALE: PortRow = { name: 'scale', dir: 'in', carries: 'signal', queue: 1 };

/** Minutes an autoscaler keeps sending 1 after its input falls under its level. */
export const COOLDOWN: SettingRow = { name: 'cooldown', min: 0, max: 1440, step: 5, value: 60 };

/** True when the part's `hold` input reads 1 or more. */
export function holding(station: Station): boolean {
  return (station.signals.get(HOLD.name) ?? 0) >= 1;
}

/** True when the part's `trigger` input reads 1 or more. */
export function triggered(station: Station): boolean {
  return (station.signals.get(TRIGGER.name) ?? 0) >= 1;
}

/** True when the part's `scale` input reads 1 or more. */
export function scaling(station: Station): boolean {
  return (station.signals.get(SCALE.name) ?? 0) >= 1;
}

/** True when `reading` passes the test of a part that compares against its level. */
export function passes(station: Station, reading: number): boolean {
  const level = station.settings[LEVEL.name] ?? LEVEL.value;
  const below = TEST.options![station.settings[TEST.name] ?? TEST.value] === 'below';
  return below ? reading < level : reading >= level;
}

/** What a part that compares sends: 1 while its signal input passes its test against its level, else 0, and 0 with nothing wired to it. */
export function compare(station: Station): number {
  const input = station.row.ports.find(p => p.dir === 'in' && p.carries === 'signal');
  const reading = input === undefined ? undefined : station.signals.get(input.name);
  return reading !== undefined && passes(station, reading) ? 1 : 0;
}

/**
 * What a part that autoscales sends at minute `t`: 1 while its signal input reads its `level` or
 * more, and for `cooldown` minutes after the last minute it did, else 0. `passed` is that last
 * minute, or -Infinity before the first. Returns the minute to remember and the number to send.
 */
export function autoscale(station: Station, t: number, passed: number): { readonly passed: number; readonly send: number } {
  const input = station.row.ports.find(p => p.dir === 'in' && p.carries === 'signal');
  const reading = input === undefined ? undefined : station.signals.get(input.name);
  const level = station.settings[LEVEL.name] ?? LEVEL.value;
  const last = reading !== undefined && reading >= level ? t : passed;
  const cooldown = station.settings[COOLDOWN.name] ?? COOLDOWN.value;
  return { passed: last, send: t - last <= cooldown ? 1 : 0 };
}
