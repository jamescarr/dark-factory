/**
 * The money on screen: which readings sit in the bank line, which in the strip, how each is
 * written with its unit, and what the end of a run says. Pure: readings in, strings out. It names
 * readings, never a part kind.
 */
import type { Reading } from '../engine/readings';
import { sightOf } from '../engine/sight';
import { dollars, sentence, text, tokens } from './format';
import { ROOT } from './tank';

/** In the bank line, in this order, when the engine returns them. The balance is always seen; runway is seen with a sensor that reports spend. */
export const BANK_KEYS: readonly string[] = ['balance', 'runway'];

/**
 * What the top bar shows besides the clock, in this order, each at the widest value it keeps room
 * for: the bank line, the player's own hours today, the run of dark days and how many things wait
 * for the player. The hours are whole minutes over 60, so after the first act of a day they carry
 * two decimals: `7.98 h`.
 */
export const BAR_WIDEST: readonly Reading[] = [
  { key: 'balance', value: 9_999_999 },
  { key: 'runway', value: 99.99 },
  { key: 'hours left', value: 7.99 },
  { key: 'dark days in a row', value: 999 },
  { key: 'waiting for you', value: 99 },
];

/** A reading's place in the top bar: kept as wide as its widest value, and empty while no sensor reports it. */
export interface BarSlot {
  readonly key: string;
  /** In characters. */
  readonly width: number;
  /** The value with its unit; empty while the reading is not seen. */
  readonly shown: string;
}

const BAR_WIDTHS = BAR_WIDEST.map(written);

/** Every slot of the top bar, always all of them in the same order, so a reading that appears or grows moves no other. */
export function barSlots(all: readonly Reading[], waiting: number): BarSlot[] {
  return BAR_WIDEST.map(({ key }, at) => {
    const reading = key === 'waiting for you' ? { key, value: waiting } : all.find(r => r.key === key);
    return { key, width: BAR_WIDTHS[at]!.length, shown: reading ? written(reading) : '' };
  });
}

/** Kept in a sensor's line, in this order, when its group has them; every other reading of the group folds under "More from" that sensor. */
export const STRIP_FIRST: readonly string[] = ['incidents', 'outage minutes', 'reputation', 'deploys', 'merged', 'subscribers', 'revenue', 'burn'];

/** Shown by a control of their own, not in the strip: the price, and the root tank beside the funding control. */
const OWN_CONTROL: readonly string[] = ['price', ROOT.key];

/**
 * What the strip may show of the readings it is given: only readings of a sensor's group. The
 * always-visible ones have a place of their own (the clock, the bank line, the queue), so none is
 * in the strip, and neither are the bank's, the price or the root tank.
 */
export function stripReadings(all: readonly Reading[]): Reading[] {
  return all.filter(r => sightOf(r.key) !== 'always' && !BANK_KEYS.includes(r.key) && !OWN_CONTROL.includes(r.key));
}

export function bankReadings(all: readonly Reading[]): Reading[] {
  return all.filter(r => BANK_KEYS.includes(r.key));
}

/** A group's readings split into the few that stay in its line and the rest, which fold away. Nothing is dropped; the line follows `STRIP_FIRST` and the fold keeps the order given. */
export function foldStrip(strip: readonly Reading[]): { view: Reading[]; fold: Reading[] } {
  return {
    view: STRIP_FIRST.flatMap(key => strip.filter(r => r.key === key)),
    fold: strip.filter(r => !STRIP_FIRST.includes(r.key)),
  };
}

/** A reading's value with its unit. A reading with no unit is written as a plain number or word. */
export function written({ key, value }: Reading): string {
  if (typeof value !== 'number') return value;
  switch (key) {
    case 'balance':
    case 'revenue':
    case 'cost':
    case 'gate cost':
    case 'outside costs':
    case 'model credits':
    case 'cloud credits':
    case 'ci credits':
      return dollars(value);
    case 'burn':
    case 'rent':
    case 'scale costs':
      return `${dollars(value)} a month`;
    case 'lead time':
    case 'change lead time':
    case 'time to restore':
      return `${text(value)} min`;
    case 'deploy frequency':
      return `${text(value)} a day`;
    case 'reputation':
    case 'knowledge freshness':
      return `${Math.round(value * 100)}%`;
    case 'runway':
    case 'months of runway':
      return value === Infinity ? '\u221e months' : `${text(value)} ${value === 1 ? 'month' : 'months'}`;
    case 'hours left':
      return `${text(value)} h`;
    case 'longest run of dark days':
    case 'dark days in a row':
      return `${text(value)} ${value === 1 ? 'day' : 'days'}`;
    case 'token spend per revenue dollar':
      return `${text(value)} ${value === 1 ? 'token' : 'tokens'}`;
    case 'root tank':
    case 'reserve tank':
    case 'part and item tanks':
    case 'tank spend':
    case 'prepaid tokens':
    case 'response tokens':
      return tokens(value);
    default:
      return text(value);
  }
}

/** The price a subscription costs per month now, or null when the readings do not carry it. */
export function priceOf(all: readonly Reading[]): number | null {
  const value = all.find(r => r.key === 'price')?.value;
  return typeof value === 'number' ? value : null;
}

export interface Ending {
  readonly title: string;
  readonly detail: string;
}

/** What the end of the run says, or null while it runs. */
export function ending(all: readonly Reading[]): Ending | null {
  const get = (key: string) => all.find(r => r.key === key)?.value;
  const reason = get('ended');
  if (typeof reason !== 'string' || reason === 'no') return null;
  const balance = get('balance');
  const day = get('day');
  const parts: string[] = [];
  if (typeof day === 'number') parts.push(`Day ${text(day)}.`);
  if (typeof balance === 'number') parts.push(`Balance ${dollars(balance)}.`);
  return { title: sentence(reason), detail: parts.join(' ') };
}
