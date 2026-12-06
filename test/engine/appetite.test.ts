import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Change } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkSegment, type SegmentRow } from '../../src/engine/market';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { deploy } from '../../src/engine/systems/deploy';
import { flow } from '../../src/engine/systems/flow';
import { MARKET, marketOf, marketState, type MarketTuning } from '../../src/engine/systems/market';
import { emit } from '../../src/engine/world';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

/** One segment with two minimum needs, which takes up `appetite` new features a month. */
const segment = (appetite: number): SegmentRow => ({
  name: 'seg',
  size: 50,
  needs: [
    { need: 0, value: 1, minimum: true },
    { need: 1, value: 1, minimum: true },
  ],
  price: 10,
  patience: 0.1,
  appetite,
});

/** Every step of the funnel takes a day, and nobody leaves or forgets on their own. */
const quick: MarketTuning = {
  ...MARKET,
  awarenessPerDay: 1,
  buzzHalfLifeDays: Infinity,
  awarenessFadePerDay: 0,
  visitPerDay: 1,
  signupRate: 1,
  activationPerDay: 1,
  decidePerDay: 1,
  churnPerMonth: 0,
  defectChurnPerMonth: 0,
};

const rulesOf = (row: SegmentRow, tuning: MarketTuning = quick) =>
  makeRules({
    parts: ['fixture', 'deploy', 'merge', 'production'].map(kind => RULES.parts.get(kind)!),
    systems: [deploy, flow, marketOf([row], tuning)],
    acts: [],
  });

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

/** A deploy that fires on merge, into production, and a fixture that makes one merged change answering `need` and sends it there. */
function ship(run: Run, need: number) {
  if (run.world.nextPartId === 1) {
    send(
      run,
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id: 1, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    );
  }
  const id = run.world.nextPartId;
  const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
  send(run, { type: 'place', kind: 'fixture', x: 0, y: id * 160 }, set('item', 1), set('count', 1), set('need', need), set('merged', 1));
  send(run, { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' });
}

const stock = (run: Run) => marketState(run.world)!.stocks[0]!;

describe('a segment takes up only so many new features a month', () => {
  test('a row needs an appetite that is a whole number of at least 1', () => {
    expect(() => checkSegment(segment(1))).not.toThrow();
    expect(() => checkSegment(segment(0))).toThrow('appetite');
    expect(() => checkSegment(segment(1.5))).toThrow('appetite');
  });

  test('a feature past the appetite brings no users that month, costs upkeep from the day it ships and is taken up when the month turns', () => {
    const run = openRun(new Run(rulesOf(segment(1)), 1));
    ship(run, 0);
    ship(run, 1);
    runTo(run, 25 * DAY);
    expect(read(run)).toMatchObject({ features: 2, 'features past appetite': 1, subscribers: 0, 'signed up': 0 });
    // Both features cost upkeep, the one that waits too.
    expect(read(run).upkeep).toBe(2 * MARKET.upkeepPerMonth * (2 - 1));
    expect(stock(run).waiting.size).toBe(1);

    runTo(run, MONTH + 5 * DAY);
    expect(stock(run).waiting.size).toBe(0);
    expect(read(run).subscribers).toBeGreaterThan(0);
    expect(read(run)['features past appetite']).toBe(1);
  });

  test('with room for both, the same two features bring users in the first month', () => {
    const run = openRun(new Run(rulesOf(segment(2)), 1));
    ship(run, 0);
    ship(run, 1);
    runTo(run, 25 * DAY);
    expect(read(run)['features past appetite']).toBe(0);
    expect(read(run).subscribers).toBeGreaterThan(0);
  });

  test('features that wait are taken up oldest first, as many as the appetite allows each month', () => {
    const run = openRun(new Run(rulesOf(segment(1)), 1));
    for (const need of [0, 0, 0, 1]) ship(run, need);
    runTo(run, DAY);
    const waiting = [...stock(run).waiting];
    expect(waiting.length).toBe(3);
    runTo(run, MONTH + DAY);
    expect([...stock(run).waiting]).toEqual(waiting.slice(1));
    runTo(run, 2 * MONTH + DAY);
    expect([...stock(run).waiting]).toEqual(waiting.slice(2));
    runTo(run, 3 * MONTH + DAY);
    expect(stock(run).waiting.size).toBe(0);
    // Each of the three that waited counts once, however long it waited.
    expect(read(run)['features past appetite']).toBe(3);
  });

  test('a feature no segment needs is never past an appetite', () => {
    const run = openRun(new Run(rulesOf(segment(1)), 1));
    for (const need of [5, 6, 7]) ship(run, need);
    runTo(run, 2 * DAY);
    expect(read(run)).toMatchObject({ features: 3, 'features past appetite': 0 });
  });
});

describe('value fades from the day a request arrives', () => {
  /** A run whose one change ships `waited` days after day 1, as built from a request that arrived on day 1 worth `value`. */
  function shippedAfter(waited: number, value: number, tuning: MarketTuning = MARKET): Run {
    const run = openRun(new Run(rulesOf({ ...segment(4), needs: [{ need: 0, value: 1, minimum: true }] }, tuning), 1));
    send(run, { type: 'place', kind: 'fixture', x: 0, y: 0 }, { type: 'set', id: 1, setting: 'item', value: 1 }, { type: 'set', id: 1, setting: 'count', value: 1 }, { type: 'set', id: 1, setting: 'need', value: 0 });
    runTo(run, DAY);
    const change = [...run.world.items.values()].find((i): i is Change => i.type === 'change')!;
    emit(run.world, 'request', { op: 'arrived', id: change.id, value, kind: 'feature', source: 'hand', wanted: 0.5, day: 1 });
    runTo(run, (1 + waited) * DAY);
    run.world.items.set(900, { id: 900, type: 'release', changes: [change] });
    emit(run.world, 'deploy', { op: 'live', id: 900, part: 2, changes: 1 });
    return run;
  }

  test('a request that waited a half-life lost half its value, and a request that shipped the day it arrived lost none', () => {
    expect(read(shippedAfter(MARKET.waitingHalfLifeDays, 0.8))['value lost waiting']).toBeCloseTo(0.4, 2);
    expect(read(shippedAfter(0, 0.8))['value lost waiting']).toBe(0);
    expect(read(shippedAfter(2 * MARKET.waitingHalfLifeDays, 0.8))['value lost waiting']).toBeCloseTo(0.6, 2);
  });

  test('what shipped fades after, more slowly than what waits, and the true value is what a sensor would show', () => {
    expect(MARKET.shippedHalfLifeDays).toBeGreaterThan(MARKET.waitingHalfLifeDays);
    const run = shippedAfter(10, 0.8);
    const start = marketState(run.world)!.features[0]!.value!;
    expect(start).toBeCloseTo(0.8 * 0.5 ** (10 / MARKET.waitingHalfLifeDays), 9);
    runTo(run, (10 + MARKET.shippedHalfLifeDays) * DAY);
    expect(marketState(run.world)!.features[0]!.value! / start).toBeCloseTo(0.5, 2);
    expect(marketState(run.world)!.worth.built[0]!.value).toBe(0.8);
  });

  test('a feature whose value has faded answers less of its need', () => {
    const fresh = shippedAfter(0, 0.9, quick);
    const stale = shippedAfter(400, 0.9, quick);
    runTo(fresh, 2 * MONTH);
    runTo(stale, 400 * DAY + MONTH);
    expect(stock(stale).fit).toBeLessThan(stock(fresh).fit);
  });
});

describe('shipping past the market’s appetite', () => {
  const line = (lines: string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
  const played = (layout: string) =>
    play(RULES, { layout: LAYOUTS.find(l => l.name === layout)!, bot: BOTS.find(b => b.name === 'idle')!, days: 180, seed: 1 });

  test('ship-flood adds upkeep and holds users off; it ends with no more subscribers than ship-fit', () => {
    const flood = played('ship-flood');
    const fit = played('ship-fit');
    expect(Number(line(flood.lines, 'features past appetite'))).toBeGreaterThan(0);
    expect(Number(line(fit.lines, 'features past appetite'))).toBe(0);
    expect(Number(line(flood.lines, 'upkeep'))).toBeGreaterThan(Number(line(fit.lines, 'upkeep')));
    expect(Number(line(flood.lines, 'subscribers'))).toBeLessThanOrEqual(Number(line(fit.lines, 'subscribers')));
    const months = (lines: string[]) => line(lines, 'subscribers by month').split(', ').map(Number);
    expect(months(flood.lines)[0]!).toBeLessThan(months(fit.lines)[0]!);
    expect(flood.replayMatches).toBe(true);
  });
});
