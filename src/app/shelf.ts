/**
 * The words and the rules of the parts shelf, apart from the page: what stops a part being picked
 * up, the line that says what unlocks it, its rent, what names an entry, what its card says (what it
 * takes, gives, signals and bills, and how many are on the board), what a press on an entry does, and
 * which parts a filter keeps. Pure: rows, the shelf's reading of a row and a few facts in, strings and
 * flags out. It names no part kind; everything about a part comes from its row and its reading.
 */
import { MILESTONES } from '../engine/milestones';
import type { PartRow } from '../engine/part';
import type { ShelfReading } from '../engine/readings';
import { dollars, sentence } from './format';
import { bill, reveals } from './sensors';

/** How an account is written where it is not written as it is named. */
const ACCOUNTS: Readonly<Record<string, string>> = { ci: 'CI' };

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
 * its unit, or `locked` and what unlocks it (`unlock` is the row's milestone): `Chaos, locked, after
 * 100 subscribers`. The column's head is for the eye, so the unit is heard on every entry.
 */
export function entryName(row: Pick<PartRow, 'kind' | 'rent'>, now: Standing, unlock: string): string {
  const kind = sentence(row.kind);
  if (now === 'locked') return `${kind}, locked, ${unlockClause(unlock)}`;
  return `${kind}, ${now === 'new' ? 'new, ' : ''}${rentLine(row.rent)}`;
}

/** What a part's card says, line by line, in the order shown; an empty line is not shown. */
export interface CardLines {
  /** The part's role, in one word. */
  readonly role: string;
  readonly says: string;
  /** What a sensor lets the player see; empty for a part that reports nothing. */
  readonly reveals: string;
  /** What its work inputs take: `Takes tickets, requests and changes.`; empty for a part with none. */
  readonly takes: string;
  /** What its work outputs give: `Gives changes.`; empty for a part with none. */
  readonly gives: string;
  /** Its signal inputs by name: `Signals in: hold, advice, tools.`; empty for a part with none. */
  readonly signalsIn: string;
  /** Its signal outputs by name: `Signals out: alert.`; empty for a part with none. */
  readonly signalsOut: string;
  /** The account each item it works bills: `Bills tokens for each item.`; empty for a part that bills none. */
  readonly bills: string;
  /** The rent with its unit, and the bill for users when it has one: `$60 a month`, `No rent`, `$60 a month + $30 per 1,000 users`. */
  readonly rent: string;
  /** How many of the kind are on the board: `On the board: 2.` */
  readonly placed: string;
  /** What unlocks a locked part, as one line; empty once it may be placed. */
  readonly unlock: string;
}

/** Words joined as a sentence lists them: `a`, `a and b`, `a, b and c`. */
export function listed(words: readonly string[]): string {
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** `offer` is the engine's shelf reading of the same row: the rent and every line below the role's come from it. */
export function cardLines(row: Pick<PartRow, 'role' | 'says' | 'unlock' | 'reports'>, offer: ShelfReading, locked: boolean): CardLines {
  const work = (verb: string, types: readonly string[]) => (types.length === 0 ? '' : `${verb} ${listed(types.map(type => `${type}s`))}.`);
  const signals = (way: string, names: readonly string[]) => (names.length === 0 ? '' : `Signals ${way}: ${names.join(', ')}.`);
  return {
    role: sentence(row.role),
    says: row.says,
    reveals: reveals(row),
    takes: work('Takes', offer.takes),
    gives: work('Gives', offer.gives),
    signalsIn: signals('in', offer.signalsIn),
    signalsOut: signals('out', offer.signalsOut),
    bills: offer.bills === '' ? '' : `Bills ${ACCOUNTS[offer.bills] ?? offer.bills} for each item.`,
    rent: offer.perUser > 0 ? bill(offer.rent, offer.perUser) : sentence(rentLine(offer.rent)),
    placed: `On the board: ${offer.placed}.`,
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

/**
 * The part Enter in the filter picks up, of `rows` (the parts the filter keeps that may be picked up, in the order shown): the one
 * whose kind is what was typed, else the first whose kind starts with it, else the first whose kind holds every word of it, else
 * the first. A part matched only by what it says comes after one matched by its kind, so `deploy` picks deploy and not a sensor
 * that watches deploys.
 */
export function pickOf<T extends Pick<PartRow, 'kind'>>(rows: readonly T[], query: string): T | undefined {
  const typed = query.trim().toLowerCase().replace(/\s+/g, ' ');
  const words = typed.split(' ').filter(Boolean);
  return rows.find(row => typed === row.kind) ?? rows.find(row => row.kind.startsWith(typed)) ?? rows.find(row => words.every(word => row.kind.includes(word))) ?? rows[0];
}

/** True when a part matches what was typed in the filter: every word of it is in the kind or in what the part says, in any case. An empty filter matches every part. */
export function matches(row: Pick<PartRow, 'kind' | 'says'>, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = `${row.kind} ${row.says}`.toLowerCase();
  return words.every(word => hay.includes(word));
}
