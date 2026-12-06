import type { Bot } from '../bot';
import type { Command } from '../input';
import { handwork, type Handwork } from '../handwork';
import { reached, unlocked } from '../milestone';
import type { World } from '../world';
import { bare, FIRST_PARTS } from './first-parts';

const TUNING = {
  /** The needs it answers by hand first: the hobbyists' two minimum needs. */
  byHand: [0, 1],
  /** The needs it answers once the loop is wired: the other segments' minimum needs. */
  wired: [2, 3, 4, 5],
  /** The reserve tank is topped up by `reserve` dollars whenever it falls below `reserveFloor`. */
  reserveFloor: 200,
  reserve: 500,
  /** After the six needs are answered, tickets go on in turn until the company has merged ten changes and `tickets` are written in all. */
  more: 'ten merges',
  tickets: 24,
  /** The root tank is topped up by `root` dollars whenever it falls below `rootFloor`. */
  rootFloor: 500,
  root: 1000,
};

/** The parts the loop adds to the board, in the order it places them. */
const LOOP = ['unit tests', 'review', 'merge', 'monitoring', 'responder'] as const;

/** The parts that pay once the company has merged ten changes, in the order it places them. */
const UPGRADE = ['threshold', 'fuel stop', 'holdout scenarios'] as const;

const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });

/** Subscribers, all segments together. */
function subscribers(world: World): number {
  let users = 0;
  for (const count of world.production.subscribers.values()) users += count;
  return users;
}

/** Dollars a month the parts on the board and the loop would rent. */
function rentWithLoop(world: World): number {
  let rent = 0;
  for (const part of world.parts.values()) rent += world.rules.parts.get(part.kind)!.rent;
  for (const kind of LOOP) rent += world.rules.parts.get(kind)!.rent;
  return rent;
}

/** The id of the first placed part whose row has the property. */
function find(world: World, has: (kind: string) => boolean): number {
  for (const part of world.parts.values()) if (has(part.kind)) return part.id;
  throw new Error('the board has lost a part this bot placed');
}

/** The id of the first placed part of this kind. */
const idOf = (world: World, kind: string): number => find(world, k => k === kind);

/**
 * What the loop adds once ten changes have merged and its parts are unlocked: `monitoring`'s alert
 * goes through a `threshold` to hold `deploy` while an incident is open, a `fuel stop` holds the
 * worker before the root tank is dry, and `holdout scenarios` stand between `review` and `merge`, so
 * a check a run removed is still caught.
 */
function upgrade(world: World): Command[] {
  const worker = find(world, kind => world.rules.parts.get(kind)!.role === 'worker');
  const deploy = find(world, kind => world.rules.parts.get(kind)!.deploys);
  const review = idOf(world, 'review');
  const merge = idOf(world, 'merge');
  const monitoring = idOf(world, 'monitoring');
  const old = [...world.wires.values()].find(w => w.from === review && w.fromPort === 'done' && w.to === merge);
  if (!old) throw new Error('the board has lost a wire this bot made');
  const first = world.nextPartId;
  const [threshold, fuel, holdout] = UPGRADE.map((_, i) => first + i) as [number, number, number];
  return [
    { type: 'place', kind: 'threshold', x: 1200, y: 480 },
    { type: 'place', kind: 'fuel stop', x: 0, y: 240 },
    { type: 'place', kind: 'holdout scenarios', x: 600, y: 240 },
    wire(monitoring, 'alert', threshold, 'in'),
    wire(threshold, 'out', deploy, 'hold'),
    wire(fuel, 'stop', worker, 'hold'),
    { type: 'unwire', id: old.id },
    wire(review, 'done', holdout, 'in'),
    wire(holdout, 'done', merge, 'in'),
    wire(holdout, 'failed', worker, 'rework'),
  ];
}

/** The loop: dispatch, verify (unit tests, then review), rework, merge, deploy on a schedule, and a responder fed by monitoring. */
function build(world: World): Command[] {
  const worker = find(world, kind => world.rules.parts.get(kind)!.role === 'worker');
  const deploy = find(world, kind => world.rules.parts.get(kind)!.deploys);
  const production = find(world, kind => world.rules.parts.get(kind)!.serves);
  const first = world.nextPartId;
  const [tests, review, merge, monitoring, responder] = LOOP.map((_, i) => first + i) as [number, number, number, number, number];
  return [
    { type: 'place', kind: 'unit tests', x: 240, y: 0 },
    { type: 'place', kind: 'review', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'place', kind: 'monitoring', x: 960, y: 240 },
    { type: 'place', kind: 'responder', x: 1200, y: 240 },
    wire(worker, 'done', tests, 'in'),
    wire(tests, 'done', review, 'in'),
    wire(review, 'done', merge, 'in'),
    wire(tests, 'failed', worker, 'rework'),
    wire(review, 'failed', worker, 'rework'),
    wire(merge, 'done', deploy, 'in'),
    wire(deploy, 'done', production, 'in'),
    wire(monitoring, 'alert', responder, 'alert'),
    { type: 'set', id: deploy, setting: 'fires', value: 2 },
  ];
}

/**
 * Builds a product that fits, by hand, and then wires a loop. It places a worker, a deploy and
 * production, answers the hobbyists' minimum needs one ticket at a time, and prompts, reads, merges,
 * deploys and responds by hand. Once the subscribers' month pays the rent of the loop too and every
 * part of the loop is unlocked, it wires the loop in one minute, keeps its two tanks funded, and from then on writes the other segments'
 * tickets, in turn until ten changes have merged and two dozen are written, and hands each to the worker's queue. It never responds by hand again. When
 * the parts that pay at ten merges are unlocked it adds them in one minute: `monitoring` through a `threshold` to hold `deploy`,
 * a `fuel stop` on the worker, and `holdout scenarios` before `merge`.
 */
export const shipsFit: Bot = {
  name: 'ships-fit',
  start: () => {
    const needs = [...TUNING.byHand, ...TUNING.wired];
    let written = 0;
    let wired = false;
    let upgraded = false;
    return world => {
      if (bare(world)) return [...FIRST_PARTS];
      const out: Command[] = [];
      if (wired && !upgraded && UPGRADE.every(kind => unlocked(world, kind))) {
        upgraded = true;
        out.push(...upgrade(world));
      }
      if (!wired && subscribers(world) * world.price >= rentWithLoop(world) && LOOP.every(kind => unlocked(world, kind))) {
        wired = true;
        return build(world);
      }
      if (wired) {
        if (world.tanks.reserve < TUNING.reserveFloor) out.push({ type: 'fund', tank: 'reserve', amount: TUNING.reserve });
        if (world.tanks.root < TUNING.rootFloor) out.push({ type: 'fund', tank: 'root', amount: TUNING.root });
      }
      // Once the loop is wired the other segments' tickets go on in turn, until ten changes have merged and enough are written.
      const next =
        written < needs.length && (wired || written < TUNING.byHand.length)
          ? needs[written]!
          : wired && (!reached(world, TUNING.more) || written < TUNING.tickets)
            ? TUNING.wired[written % TUNING.wired.length]!
            : null;
      const how: Handwork = { ticket: next === null ? null : { need: next }, respond: !wired, ship: true, dispatch: wired };
      const command = handwork(world, how);
      if (command?.type === 'act' && command.act === 'write ticket') written += 1;
      if (command) out.push(command);
      return out;
    };
  },
};
