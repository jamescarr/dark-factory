/**
 * Requests: what users and the player ask for. A request waits in the backlog, which is what the
 * player holds: the desk and every output nothing is wired to. A collector part files requests at
 * a rate tied to the users production serves, with seeded shares that repeat an earlier request,
 * that are loud (wanted far more than they are worth) and that are really bugs filed as
 * requests. The player files their own with `add idea`. A request is a record of numbers and
 * enum values; see `Request` in `item.ts` for what a player may see and what stays hidden.
 *
 * Placeholder numbers until the balance bullet.
 */
import { dayOf } from './clock';
import { draw, drawKey } from './draw';
import { held } from './held';
import type { Datum } from './log';
import { BUG, FULL_CLARITY, type Kind, type Request, type Size, type Ticket } from './item';
import { NEEDS } from './market';
import type { World } from './world';
import { emit } from './world';

export const REQUEST = {
  /** How far, up or down, what users seem to want strays from what the request is worth. */
  wantedNoise: 0.1,
  /** What a loud request seems to be wanted at, at least; the most is 1. The loud minorities are the loudest, so the top of what is wanted is where they sit. */
  loudFloor: 0.85,
  /** The share of its drawn value that a loud request is really worth. */
  loudValue: 0.3,
  /** The least a request is worth. */
  valueFloor: 0.05,
  /** The least clear a collected request is. */
  collectedClarity: 0.35,
  /** How much clearer than that a collected request may be, at the most. */
  collectedSpan: 0.35,
};

const VALUE = drawKey('request.value');
const WANTED = drawKey('request.wanted');
const NEED = drawKey('request.need');
const LOUD_WANTED = drawKey('request.loud wanted');
const CLARITY = drawKey('request.clarity');
const DIFFICULTY = drawKey('ticket.difficulty');

/** The two decimals a request's numbers keep. */
const hundredths = (n: number): number => Math.round(n * 100) / 100;

const clamp = (n: number): number => Math.min(1, Math.max(0, n));

/** What a request is worth, drawn from the seed and the request, in [`valueFloor`, 1]. */
export function valueOf(seed: number, id: number): number {
  return hundredths(REQUEST.valueFloor + (1 - REQUEST.valueFloor) * draw(seed, VALUE, id));
}

/** What users seem to want of a request worth `value`: the value off by up to `wantedNoise`, held in [0, 1]. */
export function wantedOf(seed: number, id: number, value: number): number {
  return hundredths(clamp(value + REQUEST.wantedNoise * (2 * draw(seed, WANTED, id) - 1)));
}

/** What users seem to want of a loud request: well above what it is worth. */
export function loudWantedOf(seed: number, id: number): number {
  return hundredths(REQUEST.loudFloor + (1 - REQUEST.loudFloor) * draw(seed, LOUD_WANTED, id));
}

/** How hard the work is that a ticket, or a request worked as one, asks for, in [0, 1]: drawn from the seed and the item's number, and never shown. */
export function difficultyOf(seed: number, id: number): number {
  return hundredths(draw(seed, DIFFICULTY, id));
}

/** How clear a collected request is: drawn from the seed and the request, from `collectedClarity` up by at most `collectedSpan`. */
export function collectedClarityOf(seed: number, id: number): number {
  return hundredths(REQUEST.collectedClarity + REQUEST.collectedSpan * draw(seed, CLARITY, id));
}

/** The ticket a request becomes, of the request's kind, small unless said otherwise, as clear as `clarity`, answering the request's need and carrying its hidden injected flag. It keeps the request's id. */
export function ticketFrom(seed: number, request: Request, clarity: number = request.clarity, size: Size = 'small'): Ticket {
  return {
    id: request.id,
    type: 'ticket',
    difficulty: difficultyOf(seed, request.id),
    size,
    clarity,
    kind: request.kind,
    ...(request.need === undefined ? {} : { need: request.need }),
    ...(request.injected ? { injected: true } : {}),
  };
}

/** The need a request answers, drawn from the seed and the request. */
export function needOf(seed: number, id: number): number {
  return Math.floor(draw(seed, NEED, id) * NEEDS);
}

export function isNeed(need: unknown): need is number {
  return typeof need === 'number' && Number.isInteger(need) && need >= 0 && need < NEEDS;
}

export type RequestSpec = Omit<Request, 'id' | 'type'>;

/** A request to file, and whether it is loud. `loud` is not on the request: it is what its `wanted` and its `value` already say, kept in the log for the count. */
export interface Filing {
  readonly spec: RequestSpec;
  readonly loud: boolean;
}

/**
 * Files a request at the end of `line`, the desk or an output port's items, and says so. `make`
 * is given the request's id, which its draws are keyed by.
 */
export function fileRequest(world: World, make: (id: number) => Filing, line: number[]): number {
  const id = world.nextItemId++;
  const { spec, loud } = make(id);
  world.items.set(id, { id, type: 'request', ...spec });
  line.push(id);
  const data: Record<string, Datum> = {
    op: 'arrived',
    id,
    source: spec.source,
    kind: spec.kind,
    wanted: spec.wanted,
    value: spec.value,
    clarity: spec.clarity,
    repeats: spec.repeats ?? 0,
    bug: spec.bug,
    loud,
    injected: spec.injected,
    day: spec.arrived,
  };
  if (spec.need !== undefined) data.need = spec.need;
  emit(world, 'request', data);
  return id;
}

/** The player's own idea: wanted by nobody yet, worth what the seed says, clear to the one who had it, answering `need` when it names one. */
export function ownRequest(world: World, id: number, kind: Kind, need: number | undefined): Filing {
  const spec = {
    kind,
    source: 'hand',
    wanted: 0,
    arrived: dayOf(world.t),
    value: valueOf(world.seed, id),
    clarity: FULL_CLARITY,
    bug: kind === BUG,
    injected: false,
    ...(need === undefined ? {} : { need }),
  };
  return { spec, loud: false };
}

/** What a request that a closed incident filed names as its source: not a part, not the player. */
export const INCIDENT_SOURCE = 'incident';

/** The bug request a closed incident files: wanted as much as it is worth, clear (the fault is known), never injected, answering no need. */
export function incidentBug(world: World, id: number): Filing {
  const value = valueOf(world.seed, id);
  const spec = {
    kind: BUG,
    source: INCIDENT_SOURCE,
    wanted: wantedOf(world.seed, id, value),
    arrived: dayOf(world.t),
    value,
    clarity: FULL_CLARITY,
    bug: true,
    injected: false,
  };
  return { spec, loud: false };
}

/** What a request that support filed names as its source: not a part, not the player. */
export const SUPPORT_SOURCE = 'support';

/** The bug request that answering a support request files: as clear as a collected one, wanted as much as it is worth, never injected, answering no need. `real` is whether it really is a bug. */
export function supportBug(world: World, id: number, real: boolean): Filing {
  const value = valueOf(world.seed, id);
  const spec = {
    kind: BUG,
    source: SUPPORT_SOURCE,
    wanted: wantedOf(world.seed, id, value),
    arrived: dayOf(world.t),
    value,
    clarity: collectedClarityOf(world.seed, id),
    bug: real,
    injected: false,
  };
  return { spec, loud: false };
}

/** The requests waiting for the player, oldest first: on the desk, then at each output nothing is wired to. */
export function backlog(world: World): Request[] {
  const out: Request[] = [];
  for (const id of held(world)) {
    const item = world.items.get(id);
    if (item?.type === 'request') out.push(item);
  }
  return out;
}
