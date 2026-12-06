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
 *
 * `comment` lets the worker ask about an item before it starts (see `questions.ts`); `write` changes
 * nothing yet. Nothing here names a part kind: the row says it connects, and a worker is connected
 * by what its `tools` input reads.
 */
import type { Station } from './factory';
import type { Request, Ticket } from './item';
import type { PortRow, SettingRow } from './part';
import type { World } from './world';

/** The signal input of a worker, and the output of a connector, that a wire joins. */
export const TOOLS: PortRow = { name: 'tools', dir: 'in', carries: 'signal', queue: 1 };

/** What a worker takes out of the backlog on its own. */
export const TAKES: SettingRow = { name: 'takes', min: 0, max: 1, step: 1, value: 0, options: ['tickets', 'tickets and requests'] };

/** Which ready item a worker takes first. */
export const ORDER: SettingRow = { name: 'order', min: 0, max: 1, step: 1, value: 0, options: ['oldest first', 'most wanted first'] };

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

/** How much users seem to want a ready item: a request as much as `wanted` says, a ticket in full. */
function wantedOf(item: Ticket | Request): number {
  return item.type === 'request' ? item.wanted : 1;
}

/** The ready item the worker takes next from the items the player holds, `held` being their numbers in the order they are held; null when none is ready for it. */
export function nextReady(world: World, held: Iterable<number>, station: Station): Ticket | Request | null {
  const requests = (station.settings[TAKES.name] ?? TAKES.value) === TAKES.options!.indexOf('tickets and requests');
  const wanted = (station.settings[ORDER.name] ?? ORDER.value) === ORDER.options!.indexOf('most wanted first');
  let best: Ticket | Request | null = null;
  for (const id of held) {
    const item = world.items.get(id);
    if (item?.type !== 'ticket' && !(requests && item?.type === 'request')) continue;
    if (best === null) best = item;
    else if (wanted ? wantedOf(item) > wantedOf(best) || (wantedOf(item) === wantedOf(best) && item.id < best.id) : item.id < best.id) best = item;
  }
  return best;
}
