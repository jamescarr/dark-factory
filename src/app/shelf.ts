/**
 * The words and the rules of the parts shelf, apart from the page: what stops a part being picked
 * up, the line that says what unlocks it, its rent, what describes an entry, and which parts a
 * filter keeps. Pure: rows and a few facts in, strings and flags out. It names no part kind;
 * everything about a part comes from its row.
 */
import { MILESTONES } from '../engine/milestones';
import type { PartRow } from '../engine/part';
import { dollars, sentence } from './format';
import { reveals } from './sensors';

/**
 * Where a part stands on the shelf: `locked` until its milestone is reached, `new` from then until
 * it is first picked up, else `ready`. A part with no milestone, and any part of an open run, is
 * never `new`: nothing about it arrived.
 */
export type Standing = 'locked' | 'new' | 'ready';

export function standing(row: Pick<PartRow, 'unlock'>, reached: boolean, open: boolean, taken: boolean): Standing {
  if (!reached) return 'locked';
  return open || row.unlock === '' || taken ? 'ready' : 'new';
}

/** What unlocks a part, as a lowercase clause: `after the first deploy`, `after 10 merges`. A milestone the engine lacks is named as it is. */
export function unlockClause(unlock: string): string {
  const row = MILESTONES.find(m => m.name === unlock);
  return row !== undefined && row.level > 1 ? `after ${row.level} ${row.count}` : `after the ${unlock}`;
}

/** The one line a locked part shows in place of what it says. */
export function lockedLine(unlock: string): string {
  return `${sentence(unlockClause(unlock))}.`;
}

/** A part's rent with its unit, as a sentence would carry it. */
export function rentLine(rent: number): string {
  return rent === 0 ? 'no rent' : `${dollars(rent)} a month`;
}

/** What an entry shows in the rent column: dollars alone (`$60`, `$0`), or `locked`. The column's head carries the unit. */
export function rentCell(rent: number, now: Standing): string {
  return now === 'locked' ? 'locked' : dollars(rent);
}

/**
 * What describes an entry, off the list: what the part says, what a sensor reveals, and its rent
 * with its unit, or what unlocks it when it is locked. A screen reader hears the unit on every entry.
 */
export function described(row: Pick<PartRow, 'says' | 'rent' | 'unlock' | 'reports'>, locked: boolean): string {
  const lines = [row.says, reveals(row), locked ? lockedLine(row.unlock) : `${sentence(rentLine(row.rent))}.`];
  return lines.filter(Boolean).join(' ');
}

/** True when a part matches what was typed in the filter: every word of it is in the kind or in what the part says, in any case. An empty filter matches every part. */
export function matches(row: Pick<PartRow, 'kind' | 'says'>, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${row.kind} ${row.says}`.toLowerCase();
  return words.every(word => hay.includes(word));
}
