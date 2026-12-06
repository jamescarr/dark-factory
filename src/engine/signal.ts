/**
 * Signals. A signal wire carries one number and keeps it until it changes. A signal input port
 * reads the largest number on the wires and taps that feed it (see `settle` in `factory.ts`), and
 * reads nothing at all while nothing feeds it.
 *
 *   hold        a signal input a part that takes work may list: while it reads 1 or more the part
 *               starts no new work. What is in work finishes; its queues fill and hold work upstream.
 *   level, test the settings of a part that compares: its output is 1 while its input passes the
 *               test against the level, else 0. With nothing wired to its input it sends 0.
 *
 * Placeholder numbers until the balance bullet.
 */
import type { PortRow, SettingRow } from './part';
import type { Station } from './factory';

export const HOLD: PortRow = { name: 'hold', dir: 'in', carries: 'signal', queue: 1 };

export const LEVEL: SettingRow = { name: 'level', min: 0, max: 100000, step: 1, value: 1 };

export const TEST: SettingRow = { name: 'test', min: 0, max: 1, step: 1, value: 0, options: ['at least', 'below'] };

/** True when the part's `hold` input reads 1 or more. */
export function holding(station: Station): boolean {
  return (station.signals.get(HOLD.name) ?? 0) >= 1;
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
