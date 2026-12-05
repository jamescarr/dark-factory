/**
 * The money on screen: which readings sit in the bank line, which in the strip, how each is
 * written with its unit, and what the end of a run says. Pure: readings in, strings out. It names
 * readings, never a part kind.
 */
import type { Reading } from '../engine/readings';
import { dollars, sentence, text, tokens } from './format';

/** Always in view, in the engine's order. */
export const BANK_KEYS: readonly string[] = ['balance', 'runway'];

/** Shown in the strip's line, in this order, when the engine returns them; every other reading folds under "More readings". */
export const STRIP_FIRST: readonly string[] = ['burn', 'revenue', 'subscribers', 'reputation'];

/** Shown by a control of their own, not in the strip. */
const OWN_CONTROL: readonly string[] = ['price'];

export function bankReadings(all: readonly Reading[]): Reading[] {
  return all.filter(r => BANK_KEYS.includes(r.key));
}

/** Burn, revenue, subscribers and reputation, then every other reading in the engine's order; never the bank's or the price. */
export function stripReadings(all: readonly Reading[]): Reading[] {
  const first = STRIP_FIRST.flatMap(key => all.filter(r => r.key === key));
  const rest = all.filter(r => !STRIP_FIRST.includes(r.key) && !BANK_KEYS.includes(r.key) && !OWN_CONTROL.includes(r.key));
  return [...first, ...rest];
}

/** The strip's readings split into the few that stay in view and the rest, which fold away. Nothing is dropped and the order is kept. */
export function foldStrip(strip: readonly Reading[]): { view: Reading[]; fold: Reading[] } {
  return { view: strip.filter(r => STRIP_FIRST.includes(r.key)), fold: strip.filter(r => !STRIP_FIRST.includes(r.key)) };
}

/** A reading's value with its unit. A reading with no unit is written as a plain number or word. */
export function written({ key, value }: Reading): string {
  if (typeof value !== 'number') return value;
  switch (key) {
    case 'balance':
    case 'revenue':
    case 'cost':
      return dollars(value);
    case 'burn':
      return `${dollars(value)} a month`;
    case 'reputation':
      return `${Math.round(value * 100)}%`;
    case 'runway':
    case 'months of runway':
      return value === Infinity ? '\u221e months' : `${text(value)} ${value === 1 ? 'month' : 'months'}`;
    case 'longest run of dark days':
      return `${text(value)} ${value === 1 ? 'day' : 'days'}`;
    case 'token spend per revenue dollar':
      return `${text(value)} ${value === 1 ? 'token' : 'tokens'}`;
    case 'root tank':
    case 'reserve tank':
    case 'part and item tanks':
    case 'tank spend':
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
