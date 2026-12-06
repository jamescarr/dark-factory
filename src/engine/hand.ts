/**
 * The hand: the player is one worker with one pair of hands. An act is an input that takes game
 * time. Acts wait in a queue and the hand does them one at a time, in the order they were issued.
 * It works only inside the day's attention budget, `HAND.workMinutesPerDay`; an act it cannot
 * finish today carries over to tomorrow. A day is dark when the player issued and worked no act and
 * at least one release went live: the factory shipped without them. A day with an act ends the run
 * of dark days; a day with neither leaves the run as it was.
 */
import { dayOf } from './clock';
import type { ActArgs } from './input';
import type { Datum } from './log';
import type { Reading } from './readings';
import type { World } from './world';

export const HAND = { workMinutesPerDay: 480 } as const;

interface Job {
  readonly id: number;
  readonly act: string;
  readonly args: ActArgs;
}

export interface Hand {
  /** Issued and not yet picked up, oldest first. */
  readonly queue: Job[];
  /** The act in hand, with the working minutes it still needs. */
  current: (Job & { left: number }) | null;
  /** Acts issued so far. */
  issued: number;
  /** Acts issued so far, by act name. */
  readonly byAct: Map<string, number>;
  /** Acts finished. */
  done: number;
  /** The day `spent` counts for. */
  day: number;
  /** Working minutes used on `day`. */
  spent: number;
  /** The last day an act was issued or worked; -1 before any. */
  lastActDay: number;
  /** Dark days settled in the run now open: days a release went live on and no act was issued or worked. An act resets it. */
  dark: number;
  /** The latest day a release went live on that is not settled yet; -1 when none waits. */
  liveDay: number;
  /** The longest run of dark days so far, settled days only. */
  longestDark: number;
  /** Items on the desk, oldest first: written by hand and not yet given to a part. The player holds them. */
  readonly desk: number[];
  /** The attempt of each change the player last read, by item id. A rerolled change is unread again. */
  readonly read: Map<number, number>;
}

export function newHand(): Hand {
  return { queue: [], current: null, issued: 0, byAct: new Map(), done: 0, day: 0, spent: 0, lastActDay: -1, dark: 0, liveDay: -1, longestDark: 0, desk: [], read: new Map() };
}

// Not `emit` from './world': that module imports this one.
function note(world: World, kind: string, data: Record<string, Datum>): void {
  world.log.append({ t: world.t, kind, data });
}

/** Settles the day a release last went live on, once that day is over: a day without an act adds to the run. */
function settle(hand: Hand, today: number): void {
  if (hand.liveDay < 0 || hand.liveDay >= today) return;
  if (hand.liveDay !== hand.lastActDay) {
    hand.dark += 1;
    hand.longestDark = Math.max(hand.longestDark, hand.dark);
  }
  hand.liveDay = -1;
}

/** Records that an act was issued or worked on `day`: it ends the run of dark days. */
function touch(hand: Hand, day: number): void {
  if (day === hand.lastActDay) return;
  settle(hand, day);
  hand.dark = 0;
  hand.lastActDay = day;
}

/** A release went live. A day with one and no act, once it is over, is dark; a day with neither leaves the run as it was. */
export function released(world: World): void {
  const { hand } = world;
  const today = dayOf(world.t);
  settle(hand, today);
  hand.liveDay = today;
}

/** Put an act the world has accepted in the queue. The hand starts on it when it is free. */
export function enqueue(world: World, act: string, args: ActArgs): void {
  const { hand } = world;
  const id = ++hand.issued;
  hand.byAct.set(act, (hand.byAct.get(act) ?? 0) + 1);
  hand.queue.push({ id, act, args });
  touch(hand, dayOf(world.t));
  const data: Record<string, Datum> = { act, id };
  for (const [key, value] of Object.entries(args)) data[`arg.${key}`] = value;
  note(world, 'act', data);
}

/** The next queued act the world does not refuse, taken in hand. A refused one is dropped, with its reason, and costs no time. */
function pickUp(world: World, hand: Hand): NonNullable<Hand['current']> | null {
  for (let job = hand.queue.shift(); job; job = hand.queue.shift()) {
    const act = world.rules.acts.get(job.act)!;
    const why = act.refuses(world, job.args);
    if (why !== null) {
      note(world, 'act dropped', { id: job.id, act: job.act, reason: why });
      continue;
    }
    const minutes = act.minutes(world, job.args);
    if (!Number.isInteger(minutes) || minutes < 1) {
      throw new RangeError(`act ${job.act} must take a whole number of minutes, at least 1, got ${minutes}`);
    }
    note(world, 'act started', { id: job.id, act: job.act, minutes });
    return { ...job, left: minutes };
  }
  return null;
}

/** One minute of the hand's day, run before the systems. */
export function work(world: World): void {
  const { hand } = world;
  const today = dayOf(world.t);
  if (hand.day !== today) {
    hand.day = today;
    hand.spent = 0;
  }
  if (hand.spent >= HAND.workMinutesPerDay) return;
  hand.current ??= pickUp(world, hand);
  const job = hand.current;
  if (!job) return;
  job.left -= 1;
  hand.spent += 1;
  touch(hand, today);
  if (job.left > 0) return;

  hand.current = null;
  const act = world.rules.acts.get(job.act)!;
  const why = act.refuses(world, job.args);
  if (why !== null) {
    note(world, 'act dropped', { id: job.id, act: job.act, reason: why });
    return;
  }
  hand.done += 1;
  note(world, 'act done', { id: job.id, act: job.act });
  act.apply(world, job.args);
}

/** Working minutes the hand has left today. */
export function minutesLeft(world: World): number {
  const { hand } = world;
  return HAND.workMinutesPerDay - (hand.day === dayOf(world.t) ? hand.spent : 0);
}

/** The run of dark days now: the settled days, and yesterday or earlier if a release went live on it and no act did. The day in progress is not counted. */
export function darkStreak(world: World): number {
  const { hand } = world;
  const open = hand.liveDay >= 0 && hand.liveDay < dayOf(world.t) && hand.liveDay !== hand.lastActDay;
  return hand.dark + (open ? 1 : 0);
}

/** The longest run of dark days so far, counting the run still open. */
export function longestDarkRun(world: World): number {
  return Math.max(world.hand.longestDark, darkStreak(world));
}

export function handReadings(world: World): Reading[] {
  const { hand } = world;
  return [
    { key: 'acts', value: hand.issued },
    {
      key: 'acts by name',
      value: hand.issued === 0 ? 'none' : [...hand.byAct].sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, count]) => `${name} ${count}`).join(', '),
    },
    { key: 'acts done', value: hand.done },
    { key: 'acts waiting', value: hand.queue.length + (hand.current ? 1 : 0) },
    { key: 'hours left', value: minutesLeft(world) / 60 },
    { key: 'dark days in a row', value: darkStreak(world) },
  ];
}
