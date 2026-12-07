/**
 * The words and the rules of the parts shelf, apart from the page: what stops a part being picked
 * up, the line that says what unlocks it, its rent, what names an entry, what its card says, what
 * a press on an entry does, and which parts a filter keeps. Pure: rows and a few facts in, strings
 * and flags out. It names no part kind; everything about a part comes from its row.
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
 * What a screen reader hears as an entry's name: the kind, `new` while it is new, and its rent with
 * its unit, or `locked`. The column's head is for the eye, so the unit is heard on every entry.
 */
export function entryName(row: Pick<PartRow, 'kind' | 'rent'>, now: Standing): string {
  const kind = sentence(row.kind);
  if (now === 'locked') return `${kind}, locked`;
  return `${kind}, ${now === 'new' ? 'new, ' : ''}${rentLine(row.rent)}`;
}

/** What a part's card says, line by line; an empty line is not shown. */
export interface CardLines {
  /** The part's role, in one word. */
  readonly role: string;
  readonly says: string;
  /** What a sensor lets the player see; empty for a part that reports nothing. */
  readonly reveals: string;
  /** The rent with its unit: `$60 a month`, or `No rent`. */
  readonly rent: string;
  /** What unlocks a locked part, as one line; empty once it may be placed. */
  readonly unlock: string;
}

export function cardLines(row: Pick<PartRow, 'role' | 'says' | 'rent' | 'unlock' | 'reports'>, locked: boolean): CardLines {
  return {
    role: sentence(row.role),
    says: row.says,
    reveals: reveals(row),
    rent: sentence(rentLine(row.rent)),
    unlock: locked ? lockedLine(row.unlock) : '',
  };
}

/** What pressed an entry: a key (Enter or Space), a mouse or pen, or a finger. */
export type Press = 'key' | 'mouse' | 'touch';

/**
 * How a press on an unlocked entry picks its part up, besides selecting it: a key holds it at the
 * middle of the view, and a mouse beside the board holds it under the pointer. A tap, and a click
 * where the rails are drawers, only select it, so its card is read in the open drawer: null.
 */
export function gripOf(press: Press, drawers: boolean): 'key' | 'click' | null {
  if (press === 'key') return 'key';
  return press === 'mouse' && !drawers ? 'click' : null;
}

/** True when a part matches what was typed in the filter: every word of it is in the kind or in what the part says, in any case. An empty filter matches every part. */
export function matches(row: Pick<PartRow, 'kind' | 'says'>, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${row.kind} ${row.says}`.toLowerCase();
  return words.every(word => hay.includes(word));
}
