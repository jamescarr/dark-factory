/**
 * What `ships-fit`, `loop-first` and `top-first` share: a worker, a deploy and production first;
 * the loop once it pays, or at once; the upgrade, the support desk, the pull parts and the doc
 * gardener as the run earns them; tickets by hand until the loop takes them. The bots differ only
 * in their opening.
 */
import type { Policy } from '../bot';
import { dayOf } from '../clock';
import { headroom } from '../effect';
import { handwork, type Handwork } from '../handwork';
import type { Command } from '../input';
import { unlocked } from '../milestone';
import { asking } from '../questions';
import { readings } from '../readings';
import { LAUNCH } from '../systems/launches';
import { retired, swapTarget, VERSION } from '../versions';
import type { World } from '../world';
import { bare, firstParts } from './first-parts';

/** How a bot of this family opens: the worker it places first, and whether it builds the loop at once instead of once revenue covers its rent. */
export interface Opening {
  readonly worker: string;
  readonly loopFirst: boolean;
}

const TUNING = {
  /** The needs it answers by hand first: the hobbyists' two minimum needs. */
  byHand: [0, 1],
  /** The needs it answers once the loop is wired: the other segments' minimum needs. */
  wired: [2, 3, 4, 5],
  /** The reserve tank is topped up by `reserve` dollars whenever it falls below `reserveFloor`. */
  reserveFloor: 200,
  reserve: 500,
  /** After the six needs are answered, tickets go on in turn until the company has merged `more` changes and `tickets` are written in all. */
  more: 10,
  tickets: 24,
  /** It wires the loop once `loopReleases` releases are live and `loopIncidents` incidents have opened, and the month's revenue covers the loop's rent. */
  loopReleases: 1,
  loopIncidents: 1,
  /** It adds the upgrade once `upgradeMerges` changes have merged. */
  upgradeMerges: 10,
  /** It pulls work from users once the company has `pullSubscribers` subscribers and has merged `pullMerges` changes, and the error budget is on the shelf. */
  pullSubscribers: 1,
  pullMerges: 10,
  /** It places the doc gardener once `gardenMerges` changes have merged. */
  gardenMerges: 50,
  /** The root tank is topped up by `root` dollars whenever it falls below `rootFloor`, or below `gauged` times what a fuel stop on the board stops at. */
  rootFloor: 500,
  root: 1000,
  gauged: 2,
  /** The worker's `mix` setting: mostly fixes, so the requests users send in do not flood the product with features it cannot keep up. */
  mix: 3,
  /** The clarity under which the worker asks before it starts: above what refinement makes, so it asks about every refined ticket. */
  askBelow: 0.85,
  /** Minutes between the doc gardener's passes: one a month. */
  gardenEvery: 43200,
  /** Dollars a month it spends on marketing once the worker takes from the backlog, and the tier that writes it. */
  budget: 300,
  writer: 'mid',
  /** Days between launches; a launch waits while production could not take the traffic it brings. */
  launchEvery: 120,
  /** Every `planEvery` days it writes `reliability` reliability tickets, and one more for each `perIncident` incidents opened since the last time. */
  planEvery: 7,
  reliability: 1,
  perIncident: 1,
};

/** The parts the loop adds to the board, in the order it places them. */
const LOOP = ['unit tests', 'review', 'merge', 'monitoring', 'responder'] as const;

/** The parts that pay once the company has merged `upgradeMerges` changes, in the order it places them. */
const UPGRADE = ['threshold', 'fuel stop', 'holdout scenarios'] as const;

/** The parts that turn what users ask for into work the worker takes itself, in the order it places them. */
const PULL = ['feedback collector', 'refinement', 'tracker connector', 'error budget'] as const;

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

/** What it counts of the run, read off the log: releases gone live and changes merged. */
interface Counts {
  releases: number;
  merges: number;
}

/** Counts releases and merges from the log, reading each event once: the events from `cursor` on are folded in on each call. */
function counter(): (world: World) => Counts {
  const counts: Counts = { releases: 0, merges: 0 };
  let cursor = 0;
  return world => {
    const events = world.log.events;
    for (; cursor < events.length; cursor++) {
      const { kind, data } = events[cursor]!;
      switch (kind) {
        case 'deploy':
          if (data.op === 'live') counts.releases += 1;
          break;
        case 'item':
          if (data.op === 'merged') counts.merges += 1;
      }
    }
    return counts;
  };
}

/** The id of the first placed part whose row has the property. */
function find(world: World, has: (kind: string) => boolean): number {
  for (const part of world.parts.values()) if (has(part.kind)) return part.id;
  throw new Error('the board has lost a part this bot placed');
}

/** The id of the first placed part of this kind. */
const idOf = (world: World, kind: string): number => find(world, k => k === kind);

/** The worker it placed first. */
const workerOf = (world: World): number => find(world, kind => world.rules.parts.get(kind)!.role === 'worker');

/** The root tank level under which a fuel stop on the board stops the worker; 0 with none placed. */
function gaugedAt(world: World): number {
  let level = 0;
  for (const station of world.stations.values()) if (station.row.gauges) level = Math.max(level, (station.settings.floor ?? 0) * world.tanks.filled);
  return level;
}

/**
 * What the loop adds once `upgradeMerges` changes have merged: `monitoring`'s alert
 * goes through a `threshold` to hold `deploy` while an incident is open, a `fuel stop` holds the
 * worker before the root tank is dry, and `holdout scenarios` stand between `review` and `merge`, so
 * a check a run removed is still caught.
 */
function upgrade(world: World): Command[] {
  const worker = workerOf(world);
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
  const worker = workerOf(world);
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
 * Work from what users ask for: the `feedback collector`'s requests and the support desk's bug
 * reports go through `refinement`, whose tickets wait in the backlog; a `tracker connector` with
 * `comment` access lets the worker take them itself and ask about each before it starts; an `error
 * budget` holds refinement while the month's outage allowance is spent, so new work waits while
 * production is unsteady. Marketing starts at the same minute.
 */
function pull(world: World): Command[] {
  const worker = workerOf(world);
  const first = world.nextPartId;
  const [collector, refinement, tracker, budget] = PULL.map((_, i) => first + i) as [number, number, number, number];
  return [
    { type: 'place', kind: 'feedback collector', x: 0, y: 480 },
    { type: 'place', kind: 'refinement', x: 240, y: 480 },
    { type: 'place', kind: 'tracker connector', x: 240, y: 240 },
    { type: 'place', kind: 'error budget', x: 480, y: 720 },
    wire(collector, 'requests', refinement, 'requests'),
    wire(idOf(world, 'support desk'), 'done', refinement, 'requests'),
    wire(tracker, 'tools', worker, 'tools'),
    wire(budget, 'spent', refinement, 'hold'),
    { type: 'set', id: tracker, setting: 'access', value: 1 },
    { type: 'set', id: worker, setting: 'ask below', value: TUNING.askBelow },
    { type: 'set', id: worker, setting: 'mix', value: TUNING.mix },
    { type: 'writer', tier: TUNING.writer },
    { type: 'marketing', value: TUNING.budget },
  ];
}

/** A doc gardener beside the worker, into the same unit tests, passing once a month. */
function garden(world: World): Command[] {
  const gardener = world.nextPartId;
  return [
    { type: 'place', kind: 'doc gardener', x: 240, y: 720 },
    wire(gardener, 'done', idOf(world, 'unit tests'), 'in'),
    { type: 'set', id: gardener, setting: 'every', value: TUNING.gardenEvery },
  ];
}

/** A fresh policy that opens as `opening` says and then plays as `ships-fit` does. */
export function ships(opening: Opening): Policy {
  const needs = [...TUNING.byHand, ...TUNING.wired];
  let written = 0;
  let wired = false;
  let upgraded = false;
  let desk = false;
  let pulled = false;
  let gardened = false;
  let launched = -Infinity;
  let planned = -1;
  let owed = 0;
  let counted = 0;
  const count = counter();
  return world => {
    if (bare(world)) return firstParts(opening.worker);
    const { releases, merges } = count(world);
    if (wired && !upgraded && merges >= TUNING.upgradeMerges) {
      upgraded = true;
      return upgrade(world);
    }
    if (wired && !desk && unlocked(world, 'support desk')) {
      desk = true;
      return [{ type: 'place', kind: 'support desk', x: 720, y: 480 }];
    }
    if (upgraded && desk && !pulled && written >= TUNING.tickets && subscribers(world) >= TUNING.pullSubscribers && merges >= TUNING.pullMerges && unlocked(world, 'error budget')) {
      pulled = true;
      return pull(world);
    }
    if (pulled && !gardened && merges >= TUNING.gardenMerges) {
      gardened = true;
      return garden(world);
    }
    if (!wired && (opening.loopFirst || (releases >= TUNING.loopReleases && world.production.opened >= TUNING.loopIncidents && subscribers(world) * world.price >= rentWithLoop(world)))) {
      wired = true;
      return build(world);
    }
    const out: Command[] = [];
    if (wired) {
      if (world.tanks.reserve < TUNING.reserveFloor) out.push({ type: 'fund', tank: 'reserve', amount: TUNING.reserve });
      if (world.tanks.root < Math.max(TUNING.rootFloor, TUNING.gauged * gaugedAt(world))) out.push({ type: 'fund', tank: 'root', amount: TUNING.root });
    }
    // A worker whose model version has stopped moves to the newest one still running.
    for (const [id, station] of world.stations) {
      const value = retired(world, station) ? swapTarget(world, station, false) : null;
      if (value !== null) out.push({ type: 'set', id, setting: VERSION.name, value });
    }
    if (!pulled) {
      const next =
        written < needs.length && (wired || written < TUNING.byHand.length)
          ? needs[written]!
          : wired && (merges < TUNING.more || written < TUNING.tickets)
            ? TUNING.wired[written % TUNING.wired.length]!
            : null;
      const how: Handwork = { ticket: next === null ? null : { need: next }, respond: !wired, ship: true, dispatch: wired };
      const command = handwork(world, how);
      if (command?.type === 'act' && command.act === 'write ticket') written += 1;
      if (command) out.push(command);
      return out;
    }
    if (world.hand.queue.length > 0 || world.hand.current !== null) return out;
    const day = dayOf(world.t);
    if (day - launched >= TUNING.launchEvery && subscribers(world) * LAUNCH.traffic <= headroom(world)) {
      launched = day;
      out.push({ type: 'act', act: 'launch', args: {} });
      return out;
    }
    if (day % TUNING.planEvery === 0 && planned !== day) {
      planned = day;
      const opened = Number(readings(world).find(reading => reading.key === 'incidents')!.value);
      owed += opened - counted;
      counted = opened;
      const tickets = TUNING.reliability + Math.floor(owed / TUNING.perIncident);
      owed %= TUNING.perIncident;
      for (let i = 0; i < tickets; i++) out.push({ type: 'act', act: 'write ticket', args: { kind: 'reliability' } });
      return out;
    }
    if (asking(world).length > 0) {
      const command = handwork(world, { ticket: null, respond: false, ship: false, dispatch: true });
      if (command) out.push(command);
    }
    return out;
  };
}
