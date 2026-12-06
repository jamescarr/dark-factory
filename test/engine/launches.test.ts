import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { launching } from '../../src/engine/effect';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { bestFits, noveltyOf, type Feature } from '../../src/engine/market';
import { play } from '../../src/engine/play';
import { actRefusal, readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';
import { hobbyists } from '../../src/engine/segments/hobbyists';
import { LAUNCH } from '../../src/engine/systems/launches';
import { MARKET } from '../../src/engine/systems/market';
import { REPUTATION } from '../../src/engine/systems/reputation';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const lifts = (run: Run): number[] => String(read(run)['launch lift']).split(', ').map(Number);
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const launch: Command = { type: 'act', act: 'launch', args: {} };

/** `ship-fit` with the deck off and `users` pinned: two changes ship on the first day and nothing else happens. */
function shipFit(users: number): Run {
  const run = new Run(RULES, 1);
  send(run, { type: 'deck', dealt: false }, ...LAYOUTS.find(l => l.name === 'ship-fit')!.inputs, { type: 'traffic', users });
  return run;
}

const feature = (need: number, fit: number): Feature => ({ id: need, need, fit, quality: 1, upkeep: 0 });

describe('launches', () => {
  test('a second launch with nothing new lifts far less than the first', () => {
    const layout = LAYOUTS.find(l => l.name === 'live')!;
    const bot = BOTS.find(b => b.name === 'launcher')!;
    const { lines, replayMatches } = play(RULES, { layout, bot, days: 120, seed: 1 });
    const out = Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));
    const [first, second] = String(out['launch lift']).split(', ').map(Number) as [number, number];
    expect(first).toBeGreaterThan(0);
    expect(second).toBeLessThan(first / 4);
    expect(Number(out.launches)).toBe(3);
    expect(replayMatches).toBe(true);

    const run = shipFit(100);
    runTo(run, 5 * DAY);
    send(run, launch);
    runTo(run, 12 * DAY);
    send(run, launch);
    runTo(run, 20 * DAY);
    const [one, two] = lifts(run) as [number, number];
    expect(one).toBeGreaterThan(0);
    // Nothing shipped in between: only the stale share of the burst is left to reach.
    expect(two).toBeGreaterThan(0);
    expect(two).toBeLessThan(one / 10);
  });

  test('nothing is new where nothing answers a need better than it was answered', () => {
    const before = bestFits([]);
    const now = bestFits([feature(0, 0.8), feature(1, 0.5), feature(7, 1)]);
    // Needs 0 and 1 of the hobbyists are worth 1 and 0.6 of 2: need 7 is theirs to ignore.
    expect(noveltyOf(hobbyists, before, now)).toBeCloseTo((0.8 + 0.6 * 0.5) / 2, 9);
    expect(noveltyOf(hobbyists, now, now)).toBe(0);
    // A worse answer than before is not new, and does not take from a better one.
    expect(noveltyOf(hobbyists, now, bestFits([feature(0, 0.4), feature(1, 0.9)]))).toBeCloseTo((0.6 * 0.4) / 2, 9);
    expect(noveltyOf(hobbyists, bestFits([feature(0, 1)]), now)).toBeCloseTo((0.6 * 0.5) / 2, 9);
  });

  test('a launch needs a feature in the product and no launch under way', () => {
    const empty = new Run(RULES, 1);
    expect(actRefusal(empty.world, 'launch', {})).toBe(REASONS.noFeatures);
    expect(empty.submit(launch)).toBe(false);

    const run = shipFit(100);
    runTo(run, 5 * DAY);
    expect(actRefusal(run.world, 'launch', {})).toBeNull();
    send(run, launch);
    runTo(run, 5 * DAY + 600);
    expect(launching(run.world)).toBe(true);
    expect(actRefusal(run.world, 'launch', {})).toBe(REASONS.launchUnderWay);
    expect(run.submit(launch)).toBe(false);
    runTo(run, 5 * DAY + 600 + LAUNCH.days * DAY);
    expect(launching(run.world)).toBe(false);
    expect(actRefusal(run.world, 'launch', {})).toBeNull();
  });

  test('traffic multiplies for the days of a launch, and only those', () => {
    const run = shipFit(100);
    runTo(run, 5 * DAY);
    expect(read(run).users).toBe(100);
    send(run, launch);
    runTo(run, 5 * DAY + 600);
    expect(read(run).users).toBe(100 * LAUNCH.traffic);
    runTo(run, 5 * DAY + 600 + LAUNCH.days * DAY);
    expect(read(run).users).toBe(100);
  });

  test('a launch past production headroom is an outage for its days, and one within it is not', () => {
    const calm = shipFit(100);
    runTo(calm, 12 * DAY);
    send(calm, launch);
    runTo(calm, 20 * DAY);
    expect(read(calm).launches).toBe(1);
    expect(read(calm)['outage minutes during a launch']).toBe(0);
    expect(read(calm).reputation).toBe(1);

    const crowded = shipFit(200);
    runTo(crowded, 5 * DAY);
    expect(read(crowded)['outage minutes']).toBe(0);
    send(crowded, launch);
    runTo(crowded, 12 * DAY);
    const during = Number(read(crowded)['outage minutes during a launch']);
    expect(during).toBeGreaterThan(0);
    expect(during).toBeLessThanOrEqual(LAUNCH.days * DAY);
    // Every minute of the outage was inside the launch.
    expect(read(crowded)['outage minutes']).toBe(during);
    expect(read(crowded).incidents).toBe(0);
  });

  test('reputation falls twice as fast for an outage inside a launch as for the same outage outside one', () => {
    const outside = shipFit(100);
    send(outside, { type: 'outage', from: 5 * DAY, minutes: LAUNCH.days * DAY });
    runTo(outside, 12 * DAY);
    const calm = Number(read(outside).reputation);

    const crowded = shipFit(200);
    runTo(crowded, 5 * DAY);
    send(crowded, launch);
    runTo(crowded, 12 * DAY);
    const launched = Number(read(crowded).reputation);
    expect(read(crowded)['outage minutes']).toBe(read(outside)['outage minutes']);

    expect(1 - launched).toBeGreaterThan((1 - calm) * 1.5);
    expect(launched).toBeCloseTo(1 - LAUNCH.days * REPUTATION.fallPerDay * REPUTATION.launchFall + 0.02, 1);
  });

  test('the lift is a reading of the market group, and the launches are always seen', () => {
    const layout = LAYOUTS.find(l => l.name === 'live')!;
    const bot = BOTS.find(b => b.name === 'launcher')!;
    const quiet = play(RULES, { layout, bot, days: 40, seed: 1, seen: true }).lines;
    expect(quiet.some(line => line.startsWith('launches: '))).toBe(true);
    expect(quiet.some(line => line.startsWith('launch lift: '))).toBe(false);
    expect(quiet.some(line => line.startsWith('outage minutes during a launch: '))).toBe(false);
  });
});
