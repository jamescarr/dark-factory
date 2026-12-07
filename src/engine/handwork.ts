/**
 * What a player at the desk does next, for the bots that do jobs by hand. It issues one act at a
 * time, only while the hand is free and the day has hours left, and only acts a player could issue.
 * Nothing here names a part kind: a worker is a part whose row has a model, a deploy a part whose
 * row deploys, production a part whose row serves.
 */
import { minutesLeft } from './hand';
import { asking } from './questions';
import { canDeploy, type Station } from './factory';
import { findWorker, held } from './held';
import type { ActArgs, Command } from './input';
import type { ItemType } from './item';
import { FIRES, TRIGGERS } from './deploy';
import type { World } from './world';

/** Which jobs the player does, and which ticket to write when there is nothing else to do. */
export interface Handwork {
  /** The arguments of the ticket to write when nothing else waits; null writes none. */
  readonly ticket: ActArgs | null;
  /** Respond to an incident that is past detection and that no part is working. */
  readonly respond: boolean;
  /** Carry merged changes to a deploy, deploy by hand and carry releases to production. */
  readonly ship: boolean;
  /** Carry a held ticket to a worker's queue, for its trigger to start, instead of prompting it. */
  readonly dispatch: boolean;
}

const act = (name: string, args: ActArgs): Command => ({ type: 'act', act: name, args });

/** The first input port of a part that takes `type`, has room and passes `want`: where a held item could be carried. */
function carry(world: World, item: number, type: ItemType, want: (station: Station) => boolean): Command | null {
  for (const [part, station] of world.stations) {
    if (!want(station)) continue;
    for (const port of station.row.ports) {
      const queue = port.dir === 'in' && port.carries === type ? station.queues.get(port.name) : undefined;
      if (queue && queue.items.length < queue.size) return act('move item', { item, part, port: port.name });
    }
  }
  return null;
}

/** The oldest incident that is past detection and that no part is working. */
function detected(world: World): number | null {
  for (const incident of world.production.incidents.values()) if (incident.stage > 0 && incident.responder === null) return incident.id;
  return null;
}

/**
 * The next act, or null when the hand is busy, the day is spent or there is nothing to do. In this
 * order: respond to an incident; answer the oldest question a worker waits on the player for; carry a held release to production; deploy by hand what has
 * merged; carry a merged change to a deploy; merge a change read and found clean; prompt a failed
 * change again; give the oldest held ticket to a worker; read the oldest change not yet read; write
 * a ticket.
 */
export function handwork(world: World, how: Handwork): Command | null {
  const { hand } = world;
  if (hand.queue.length > 0 || hand.current !== null || minutesLeft(world) <= 0) return null;
  if (how.respond) {
    const incident = detected(world);
    if (incident !== null) return act('respond', { incident });
  }
  const asked = asking(world)[0];
  if (asked !== undefined) return act('answer', { item: asked });

  let ticket: number | null = null;
  let release: number | null = null;
  let shipped: number | null = null;
  let clean: number | null = null;
  let failed: number | null = null;
  let unread: number | null = null;
  for (const id of held(world)) {
    const item = world.items.get(id)!;
    if (item.type === 'ticket') ticket ??= id;
    else if (item.type === 'release') release ??= id;
    else if (item.type === 'request') continue;
    else if (item.merged) shipped ??= id;
    else if (hand.read.get(id) !== item.attempt) unread ??= id;
    else if (item.report?.attempt === item.attempt) failed ??= id;
    else clean ??= id;
  }

  if (how.ship) {
    const live = release === null ? null : carry(world, release, 'release', station => station.row.serves);
    if (live) return live;
    for (const [part, station] of world.stations) {
      if (station.row.deploys && TRIGGERS[station.settings[FIRES.name]!] === 'by hand' && canDeploy(world, part)) return act('deploy', { part });
    }
    const merged = shipped === null ? null : carry(world, shipped, 'change', station => station.row.deploys);
    if (merged) return merged;
  }
  if (clean !== null) return act('merge', { item: clean });
  if (failed !== null) {
    const part = findWorker(world, 'change');
    if (part !== null) return act('re-prompt', { item: failed, part });
  }
  if (ticket !== null) {
    if (how.dispatch) {
      const queued = carry(world, ticket, 'ticket', station => station.row.model !== null);
      if (queued) return queued;
    } else {
      const part = findWorker(world, 'ticket');
      if (part !== null) return act('prompt', { item: ticket, part });
    }
  }
  if (unread !== null) return act('read result', { item: unread });
  return how.ticket === null ? null : act('write ticket', how.ticket);
}
