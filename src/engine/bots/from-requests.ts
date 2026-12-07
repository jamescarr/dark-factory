import type { Policy } from '../bot';
import { dayOf } from '../clock';
import { handwork, type Handwork } from '../handwork';
import { minutesLeft } from '../hand';
import type { Command } from '../input';
import { backlogReadings, type BacklogReading } from '../readings';
import type { World } from '../world';

/** What a bot that builds from requests asks of its picker: which request of the backlog to write a ticket for next. */
export interface Picker {
  /** The number of one of `requests`, or null for none. Given only what a player may see of each. */
  pick(world: World, requests: readonly BacklogReading[]): number | null;
}

const TUNING = {
  /** Tickets it writes in all. */
  features: 72,
  /** Days between one ticket and the next. */
  pace: 2,
  /** The root tank is topped up by `root` dollars whenever it falls below `rootFloor`. */
  rootFloor: 500,
  root: 1000,
  /** Subscribers the company has before it places the sensor that reads the market, on a run that is not open. */
  sensorAfter: 1,
};

/** The parts it places when the board lacks one of the kind, each once the company has `after` subscribers or the run is open: a worker, a deploy, production and a sensor that reads the market. Clear of a collector at the origin. */
const BOARD = [
  { kind: 'worker cheap', x: 0, y: 240, after: 0 },
  { kind: 'deploy', x: 960, y: 240, after: 0 },
  { kind: 'production', x: 1200, y: 240, after: 0 },
  { kind: 'analytics', x: 480, y: 480, after: TUNING.sensorAfter },
] as const;

const placed = (world: World, kind: string): boolean => [...world.parts.values()].some(part => part.kind === kind);

/** Subscribers, all segments together. */
function subscribers(world: World): number {
  let users = 0;
  for (const count of world.production.subscribers.values()) users += count;
  return users;
}

/**
 * Builds a product from the backlog, by hand: it places a worker, a deploy, production and
 * `analytics` where the board lacks them, and then does every job by hand, in the order of
 * `handwork`: prompt, read, merge, carry to deploy, deploy, carry to production, and respond to
 * every incident. When nothing else waits and no ticket is held, it refines the request its picker
 * names and then writes a ticket from it; so at most one ticket waits ahead of the one in work. It
 * keeps the root tank funded. Two bots that differ only in their picker place the same parts and
 * pay the same rents.
 */
export function fromRequests(picker: Picker): Policy {
  let written = 0;
  /** The requests it has refined: a collected request is vague, and a hand prompt cannot make a vague ticket good. */
  const refined = new Set<number>();
  return world => {
    const out: Command[] = [];
    for (const { kind, x, y, after } of BOARD) if (!placed(world, kind) && (world.unlocks.open || subscribers(world) >= after)) out.push({ type: 'place', kind, x, y });
    if (world.tanks.root < TUNING.rootFloor) out.push({ type: 'fund', tank: 'root', amount: TUNING.root });
    const due = written < TUNING.features && dayOf(world.t) >= written * TUNING.pace;
    const free = due && world.hand.queue.length === 0 && world.hand.current === null && minutesLeft(world) > 0 && !world.hand.desk.some(id => world.items.get(id)?.type === 'ticket');
    const item = free ? picker.pick(world, backlogReadings(world)) : null;
    const refining = item !== null && !refined.has(item);
    if (refining) refined.add(item);
    const how: Handwork = { ticket: item === null || refining ? null : { item }, respond: true, ship: true, dispatch: false };
    const command = refining ? { type: 'act' as const, act: 'refine', args: { item } } : handwork(world, how);
    if (command?.type === 'act' && command.act === 'write ticket') written += 1;
    if (command) out.push(command);
    return out;
  };
}
