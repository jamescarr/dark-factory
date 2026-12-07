/**
 * The words of the player's queue: what waits for a hand, what the hand is doing, and what each
 * act would do now. Pure: readings in, strings out. It names no part kind; the verbs come from the
 * act names the engine registers, and Prompt is put first.
 */
import { NEEDS } from '../engine/market';
import type { ActReading, OfferReading, Waiting, WaitingReading } from '../engine/readings';
import { sentence, text } from './format';
import { failedBy, gaveUp } from './items';

/** The verb a player sees first. */
export const FIRST_VERB = 'prompt';

/** The word on an act's button: the act's first word in sentence case, or the whole name when another act of `names` starts with the same word, so no two buttons read alike. */
export function verb(act: string, names: Iterable<string>): string {
  const first = act.split(' ')[0]!;
  return [...names].some(other => other !== act && other.split(' ')[0] === first) ? sentence(act) : sentence(first);
}

/** The first verb first, then the rest in the order given. */
export function verbOrder(names: Iterable<string>): string[] {
  const all = [...names];
  return all.includes(FIRST_VERB) ? [FIRST_VERB, ...all.filter(n => n !== FIRST_VERB)] : all;
}

const STATE_WORDS: Readonly<Record<string, string>> = { unread: 'not read', read: 'read', failed: 'failed', merged: 'merged', asked: 'waiting on an answer' };

const PLURAL: Record<Waiting, string> = { ticket: 'tickets', change: 'changes', release: 'releases', request: 'requests', incident: 'incidents' };

export interface WaitingNote {
  /** Stays the same while the row does, so the page can keep its element. */
  readonly key: string;
  readonly what: Waiting;
  readonly title: string;
  readonly where: string;
  readonly count: number;
  /** The row holds items whose tank ran dry and who left their part by `gave up`. */
  readonly gaveUp: boolean;
}

export function describeWaiting(row: WaitingReading, nameOf: (part: number) => string): WaitingNote {
  const count = row.ids.length;
  const head = count === 1 ? `${sentence(row.what)} ${row.ids[0]}` : `${count} ${PLURAL[row.what]}`;
  const state = row.state === '' ? '' : `, ${row.conflict ? 'conflict caught' : (STATE_WORDS[row.state] ?? row.state)}${row.state === 'failed' ? `${row.gate > 0 ? ' ' : ', '}${failedBy(row.gate, nameOf)}` : ''}`;
  const where = row.place === 'desk' ? 'Your desk' : row.place === 'production' ? 'Production' : row.place === 'asked' ? 'Waiting on your answer' : `${nameOf(row.part)}, ${row.port}`;
  return { key: `${row.place}/${row.part}/${row.port}/${row.what}/${row.state}/${row.gate}${row.conflict ? '/conflict' : ''}`, what: row.what, title: `${head}${state}`, where, count, gaveUp: gaveUp(row) };
}

/** What is announced when the items `fresh` of a gave-up `row` have just landed there. */
export function describeGaveUp(row: WaitingReading, fresh: readonly number[], nameOf: (part: number) => string): string {
  const what = fresh.length === 1 ? `${sentence(row.what)} ${fresh[0]}` : `${fresh.length} ${PLURAL[row.what]}`;
  return `${what} gave up at ${nameOf(row.part)}.`;
}

/** What an act would do if the player took it now: its thing, its part and port, and its minutes. */
export function describeOffer(offer: OfferReading, waiting: readonly WaitingReading[], nameOf: (part: number) => string): string {
  const parts: string[] = [];
  const { args } = offer;
  for (const row of waiting) {
    const id = args[row.arg];
    if (typeof id === 'number' && row.ids.includes(id)) parts.push(`${row.what} ${id}`);
  }
  if (typeof args.part === 'number') parts.push(typeof args.port === 'string' ? `${nameOf(args.part)} ${args.port}` : nameOf(args.part));
  if (typeof args.need === 'number') parts.push(`need ${needLabel(args.need)}`);
  parts.push(`${text(offer.minutes)} min`);
  return `${sentence(offer.act)}: ${parts.join(', ')}`;
}

/** What an act says when it cannot be taken now: its verb and the engine's reason. */
export function refused(act: string, reason: string): string {
  return `${sentence(act)}: ${reason}`;
}

/**
 * The act in hand with its time left, and what is queued behind it. An act issued since the last minute, or outside the
 * working day, is named in hand as not started, so a pressed verb shows at once what the hand will do.
 */
export function describeHand(acts: readonly ActReading[]): { now: string; next: string } {
  const [first, ...rest] = acts;
  const now = !first ? 'Nothing' : first.left === null ? `${sentence(first.act)}, not started` : `${sentence(first.act)}, ${text(first.left)} min left`;
  const shown = rest.slice(0, 3).map(a => sentence(a.act));
  const more = rest.length - shown.length;
  return { now, next: shown.length === 0 ? 'Nothing' : `${shown.join(', ')}${more > 0 ? `, +${more}` : ''}` };
}

/** What a panel says, beside its verbs, the moment one of them was taken. */
export function queuedNote(act: string): string {
  return `${sentence(act)} queued.`;
}

/** The acts that, on nothing that waits, take the need the player names: a new idea and a new ticket. */
const NEED_ACTS: Readonly<Record<string, true>> = { 'add idea': true, 'write ticket': true };

/** A need as the player sees it: a plain number from 1. */
function needLabel(need: number): string {
  return String(need + 1);
}

/** The choices of the Need list: no need, then each need as a plain number. Nothing in it says which need earns anything. */
export function needChoices(): { readonly value: string; readonly label: string }[] {
  return [{ value: '', label: 'no need' }, ...Array.from({ length: NEEDS }, (_, need) => ({ value: String(need), label: needLabel(need) }))];
}

/** `offer` with the need the player chose, when its act takes one and it works on nothing that waits; otherwise `offer` as it is. */
export function withNeed(offer: OfferReading, need: number | null): OfferReading {
  if (need === null || !NEED_ACTS[offer.act] || offer.args.item !== undefined) return offer;
  return { ...offer, args: { ...offer.args, need } };
}

/**
 * The parts the first verb's list names: the parts it could go to now, or, while none can take it, the parts it named
 * last that are still placed. So the list stays while a worker is busy, and the verbs under it do not move.
 */
export function keptTargets(now: readonly number[], last: readonly number[], placed: (part: number) => boolean): readonly number[] {
  return now.length > 0 ? now : last.filter(placed);
}
