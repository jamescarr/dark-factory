/**
 * The tracker connector. A worker row may list a `tools` signal input and the settings `takes` and
 * `order`. A part whose row `connects` has one signal output, `tools`, and an `access` setting:
 * `read`, `comment` or `write`. While it is wired to a worker's `tools` input it sends a number
 * down the wire, 1 for `read`, 2 for `comment` and 3 for `write`, and a worker that reads any of it
 * is connected: whenever it has a free place and nothing is waiting in its own queues, it takes the
 * next ready item out of the backlog itself, with no hand.
 *
 *   ready    a ticket or a request the player holds: on the desk, or at an output nothing is
 *            wired to. A request is taken only while the worker's `takes` setting says
 *            `tickets and requests`; a request that is taken runs as a ticket.
 *   order    `oldest first` takes the lowest item number; `most wanted first` takes the one users
 *            seem to want most, a ticket the player wrote counting as wanted in full, and breaks a
 *            tie by the lower number.
 *   mix      which kind of work it takes next (see `MIXES`): `as it comes` ignores kind; any other
 *            gives each kind a share and takes, among the kinds with a ready item, the one furthest
 *            behind its share of what the worker has taken so far, then the item of that kind by
 *            its `order`. A kind with a share of 0 is never taken, so work of that kind waits
 *            for the player however idle the worker is.
 *
 * `comment` lets the worker ask about an item before it starts (see `questions.ts`); `write` lets
 * it keep the backlog up to date (see `backlog.ts`). A request a part that screens turned away is
 * not ready: it waits for the player. Nothing here names a part kind: the row says it connects, and
 * a worker is connected by what its `tools` input reads.
 */
import type { Station } from './factory';
import { KINDS, type Request, type Ticket } from './item';
import type { PortRow, SettingRow } from './part';
import type { World } from './world';

/** The `tracker` system's state. */
export interface Pulls {
  /** Items workers have taken out of the backlog themselves. */
  pulled: number;
  /** The worker that last took each such item, by the item's number. */
  readonly by: Map<number, number>;
}

/** The `tracker` system's state, or undefined when the rules have no such system. */
export function pullsOf(world: World): Pulls | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'tracker');
  return index < 0 ? undefined : (world.state[index] as Pulls);
}

/** The signal input of a worker, and the output of a connector, that a wire joins. */
export const TOOLS: PortRow = { name: 'tools', dir: 'in', carries: 'signal', queue: 1 };

/** What a worker takes out of the backlog on its own. */
export const TAKES: SettingRow = { name: 'takes', min: 0, max: 1, step: 1, value: 0, options: ['tickets', 'tickets and requests'] };

/** Which ready item a worker takes first. */
export const ORDER: SettingRow = { name: 'order', min: 0, max: 1, step: 1, value: 0, options: ['oldest first', 'most wanted first'] };

/** Which kinds of work a worker takes from the backlog, and in what share. */
export const MIX: SettingRow = { name: 'mix', min: 0, max: 3, step: 1, value: 0, options: ['as it comes', 'features only', 'even', 'mostly fixes'] };

/** The share of each kind in `KINDS` order that each `mix` option takes; none for `as it comes`, which does not look at kind. A share of 0 is a kind never taken. Placeholder numbers. */
export const MIXES: readonly (readonly number[] | null)[] = [null, [1, 0, 0, 0], [1, 1, 1, 1], [1, 3, 1, 3]];

/** `MIXES` as one flat table of numbers, for the save revision. */
export const MIX_TUNING: Readonly<Record<string, number>> = Object.fromEntries(
  MIXES.flatMap((shares, option) => (shares === null ? [] : KINDS.map((kind, i) => [`mix.${MIX.options![option]}.${kind}`, shares[i]!] as const))),
);

/** What a connector may do in the backlog. */
export const BACKLOG_ACCESS: SettingRow = { name: 'access', min: 0, max: 2, step: 1, value: 0, options: ['read', 'comment', 'write'] };

/** The number a connector sends down `tools`: 1 for the lowest access, more for each level above it. */
export function sent(station: Station): number {
  return 1 + (station.settings[BACKLOG_ACCESS.name] ?? BACKLOG_ACCESS.value);
}

/** True when the worker's `tools` input reads a connector's number: it takes from the backlog. */
export function connected(station: Station): boolean {
  return (station.signals.get(TOOLS.name) ?? 0) >= 1;
}

/** True when the worker's `tools` input reads the number of `comment` access or more: it may ask before it starts. */
export function commenting(station: Station): boolean {
  return (station.signals.get(TOOLS.name) ?? 0) >= 1 + BACKLOG_ACCESS.options!.indexOf('comment');
}

/** True when the worker's `tools` input reads the number of `write` access: it keeps the backlog up to date. */
export function writing(station: Station): boolean {
  return (station.signals.get(TOOLS.name) ?? 0) >= 1 + BACKLOG_ACCESS.options!.indexOf('write');
}

/** The requests a placed part that screens turned away and nothing is wired to take: they wait for the player and no worker takes them. */
function turnedAway(world: World): Set<number> {
  const away = new Set<number>();
  for (const station of world.stations.values()) {
    if (!station.row.screens) continue;
    const outlet = station.outlets.get('failed');
    if (outlet && outlet.wires.length === 0) for (const id of outlet.items) away.add(id);
  }
  return away;
}

/** How much users seem to want a ready item: a request as much as `wanted` says, a ticket in full. */
function wantedOf(item: Ticket | Request): number {
  return item.type === 'request' ? item.wanted : 1;
}

/** True when `item` is taken before `best` under the order: the one users seem to want more, or the lower number. */
function before(item: Ticket | Request, best: Ticket | Request, wanted: boolean): boolean {
  if (!wanted) return item.id < best.id;
  return wantedOf(item) > wantedOf(best) || (wantedOf(item) === wantedOf(best) && item.id < best.id);
}

/**
 * The ready item the worker takes next from the items the player holds, `held` being their numbers
 * in the order they are held; null when none is ready for it. Under a `mix` it takes the kind
 * furthest behind its share first: the kind with a share and a ready item that minimises the
 * items taken of it plus one, over its share, the lower kind winning a tie.
 */
export function nextReady(world: World, held: Iterable<number>, station: Station): Ticket | Request | null {
  const requests = (station.settings[TAKES.name] ?? TAKES.value) === TAKES.options!.indexOf('tickets and requests');
  const wanted = (station.settings[ORDER.name] ?? ORDER.value) === ORDER.options!.indexOf('most wanted first');
  const shares = MIXES[station.settings[MIX.name] ?? MIX.value] ?? null;
  const bests: (Ticket | Request | undefined)[] = [];
  const away = requests ? turnedAway(world) : null;
  for (const id of held) {
    const item = world.items.get(id);
    if (item?.type !== 'ticket' && !(requests && item?.type === 'request')) continue;
    if (away?.has(id)) continue;
    const kind = KINDS.indexOf(item.kind);
    // Without a mix every item competes in one pool.
    const slot = shares === null ? 0 : kind;
    if (shares !== null && shares[kind]! <= 0) continue;
    const best = bests[slot];
    if (best === undefined || before(item, best, wanted)) bests[slot] = item;
  }
  if (shares === null) return bests[0] ?? null;
  let pick: Ticket | Request | null = null;
  let behind = Infinity;
  for (let kind = 0; kind < KINDS.length; kind++) {
    const best = bests[kind];
    if (!best) continue;
    const score = ((station.pulled[kind] ?? 0) + 1) / shares[kind]!;
    if (score < behind) {
      behind = score;
      pick = best;
    }
  }
  return pick;
}
