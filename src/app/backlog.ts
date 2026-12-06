/**
 * The words of the backlog: each request as the player may know it, and the features shipped from
 * requests with what they were truly worth only where a sensor has revealed it. Pure: readings
 * in, strings out. It names no part kind; a request's source is whatever the engine says it is.
 * Nothing here reads a hidden field, because the readings it takes carry none.
 */
import type { BacklogReading, BuiltRequest, OfferReading, WaitingReading } from '../engine/readings';
import { text } from './format';

/** The acts that work on a request, in the order of their buttons. An act the run does not have is left out. */
export const BACKLOG_VERBS: readonly string[] = ['write ticket', 'refine', 'drop request'];

/** Placeholder until the balance bullet: how many waiting requests the tab lists, and how many shipped ones. */
export const BACKLOG_KEPT = { waiting: 40, shipped: 20 } as const;

/** What the engine calls the source of a request the player filed themselves. */
export const OWN_IDEA = 'hand';

/** The name of the icon a request's source shows: the icon of the part that collected it, or the idea icon for the player's own. A name the registry lacks falls back to the role icon. */
export function sourceIcon(source: string, partIcon: string | undefined): string {
  return source === OWN_IDEA ? 'idea' : (partIcon ?? '');
}

/** `62%` of a number in [0, 1]. */
const percent = (share: number): string => `${text(Math.round(share * 100))}%`;

/** `Your idea` for the player's own, else `From feedback collector`. */
function from(source: string): string {
  return source === OWN_IDEA ? 'Your idea' : `From ${source}`;
}

/** How long a request has waited, in days. */
function waited(days: number): string {
  return days <= 0 ? 'Arrived today' : `Waited ${text(days)} d`;
}

export interface RequestNote {
  readonly id: number;
  /** `Request 3, feature`. */
  readonly title: string;
  /** `Your idea, wanted 0%, arrived today`. */
  readonly detail: string;
}

export function describeRequest(request: BacklogReading): RequestNote {
  return {
    id: request.id,
    title: `Request ${request.id}, ${request.kind}`,
    detail: `${from(request.source)}, wanted ${percent(request.wanted)}, ${waited(request.waited).toLowerCase()}`,
  };
}

/** One shipped feature: the request it came from, and what it was worth when a sensor has said so. */
export function describeShipped(built: BuiltRequest): RequestNote & { readonly worth: string } {
  return {
    id: built.id,
    title: `Request ${built.id}, ${built.kind}`,
    detail: `${from(built.source)}, wanted ${percent(built.wanted)}`,
    worth: built.value === null ? 'Worth not known' : `Worth ${percent(built.value)}`,
  };
}

/** The waiting rows narrowed to the one request `id`: only the rows that hold it, each holding it alone. */
export function narrow(waiting: readonly WaitingReading[], id: number | null): WaitingReading[] {
  if (id === null) return [];
  return waiting.filter(row => row.what === 'request' && row.ids.includes(id)).map(row => ({ ...row, ids: [id] }));
}

/** The offer of an act that names this very request. An act that could also run on nothing is offered on nothing when the request is taken; that is not an offer on the request. */
export function offerOn(offers: readonly OfferReading[], act: string, id: number): OfferReading | null {
  return offers.find(o => o.act === act && o.args.item === id) ?? null;
}
