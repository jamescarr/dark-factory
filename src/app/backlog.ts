/**
 * The words of the backlog: each request as the player may know it, and the features shipped from
 * requests with what they were truly worth only where a sensor has revealed it. Pure: readings
 * in, strings out. It names no part kind; a request's source is whatever the engine says it is.
 * Nothing here reads a hidden field, because the readings it takes carry none.
 */
import type { BacklogReading, BuiltRequest, OfferReading, QuestionReading, StatusReading, ToolsReading, WaitingReading } from '../engine/readings';
import { sentence, text } from './format';
import type { WireInfo } from './wiring';

/** The acts that work on a request, in the order of their buttons. An act the run does not have is left out. */
export const BACKLOG_VERBS: readonly string[] = ['write ticket', 'refine', 'drop request'];

/** Placeholder until the balance bullet: how many waiting requests the tab lists, and how many shipped ones. */
export const BACKLOG_KEPT = { waiting: 40, shipped: 20, questions: 12, items: 30, finished: 10 } as const;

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

/** What a part is called on screen. */
export type Namer = (part: number) => string;

/** `, filed by worker mid 3` for an item an agent filed, else nothing. `filedBy` is 0 for an item nobody filed. */
function filing(filedBy: number, name: Namer): string {
  return filedBy > 0 ? `, filed by ${name(filedBy)}` : '';
}

export function describeRequest(request: BacklogReading, filedBy = 0, name: Namer = () => ''): RequestNote {
  return {
    id: request.id,
    title: `Request ${request.id}, ${request.kind}`,
    detail: `${from(request.source)}, wanted ${percent(request.wanted)}, ${waited(request.waited).toLowerCase()}${filing(filedBy, name)}`,
  };
}

/** The status word of an item of the backlog, and the worker it is about. */
function standing(status: StatusReading, name: Namer): string {
  const by = name(status.part);
  switch (status.status) {
    case 'ready':
      return 'Ready';
    case 'taken':
      return `Taken by ${by}`;
    case 'asked':
      return `Waiting on an answer, asked by ${by}`;
    case 'done':
      return `Done, marked by ${by}`;
    case 'closed':
      return `Closed by ${by}`;
  }
}

/** One item of the backlog that is not a ready request: its number and kind, and where it stands. */
export function describeStatus(status: StatusReading, name: Namer): RequestNote {
  return {
    id: status.id,
    title: `${sentence(status.what)} ${status.id}, ${status.kind}`,
    detail: `${standing(status, name)}${filing(status.filedBy, name)}`,
  };
}

/** The items the Items list shows: every one but a ready request, which the Ready list shows, and the items the player is asked about, which the Questions list shows. */
export function itemsOf(statuses: readonly StatusReading[], questions: readonly QuestionReading[]): StatusReading[] {
  const asked = new Set(questions.map(q => q.item));
  return statuses.filter(s => !(s.status === 'ready' && s.what === 'request') && !(s.status === 'asked' && asked.has(s.id)));
}

/** The filing part of each ready request, by the request's number, for the ones an agent filed. */
export function filers(statuses: readonly StatusReading[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const s of statuses) if (s.filedBy > 0) out.set(s.id, s.filedBy);
  return out;
}

/** What a question says, in the third person, and nothing else: who asks, about which field of which item. */
export function describeQuestion(question: QuestionReading, name: Namer): string {
  return `${sentence(name(question.part))} asks about the ${question.field} of ${question.what} ${question.item}`;
}

/** The part of a worker tile that names its connectors: `write`, or `comment+chat`. Empty when none is wired. */
export function toolsWord(tools: ToolsReading | null): string {
  return tools === null ? '' : tools.access.join('+');
}

/** The part of a worker tile that counts its open questions: `2 asked`. Empty when it has none. */
export function askingWord(tools: ToolsReading | null): string {
  return tools === null || tools.asking === 0 ? '' : `${text(tools.asking)} asked`;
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

/** The waiting rows narrowed to the one item `id` that a worker has a question open about: only the row that holds it, holding it alone. */
export function narrowAsked(waiting: readonly WaitingReading[], id: number): WaitingReading[] {
  return waiting.filter(row => row.place === 'asked' && row.ids.includes(id)).map(row => ({ ...row, ids: [id] }));
}

/** The offer of an act that names this very request. An act that could also run on nothing is offered on nothing when the request is taken; that is not an offer on the request. */
export function offerOn(offers: readonly OfferReading[], act: string, id: number): OfferReading | null {
  return offers.find(o => o.act === act && o.args.item === id) ?? null;
}

/**
 * Where requests go when a wire takes them before they reach the backlog: one sentence for each wire that carries
 * requests, `Requests from feedback collector 5 go to refinement 6.`, in the order the wires were drawn.
 */
export function describeRoutes(wires: Iterable<Pick<WireInfo, 'from' | 'to' | 'carries'>>, name: Namer): string[] {
  const out: string[] = [];
  for (const wire of wires) if (wire.carries === 'request') out.push(`Requests from ${name(wire.from)} go to ${name(wire.to)}.`);
  return out;
}
