import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { BREADTH, fitOf, type Feature, type SegmentRow } from '../../src/engine/market';
import { play } from '../../src/engine/play';
import { readings, revealedValues, seenReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { MARKET } from '../../src/engine/systems/market';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const bot = (name: string) => BOTS.find(b => b.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const day = (t: number) => Math.floor(t / DAY);

/**
 * The collector layout with 1,000 users pinned under a bot, for `days`. The bot's `analytics` is
 * held back until day `sensorFrom` (never, when `Infinity`).
 */
function played(botName: string, days: number, sensorFrom = 0, seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const command of layout('collector').inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users: 1000 })).toBe(true);
  const policy = bot(botName).start();
  while (run.world.t < days * DAY && run.world.ended === null) {
    for (const command of policy(run.world)) {
      if (command.type === 'place' && command.kind === 'analytics' && day(run.world.t) < sensorFrom) continue;
      run.submit(command);
    }
    run.step();
  }
  return run;
}

const revealed = (run: Run) => run.world.log.events.filter(e => e.kind === 'market' && e.data.op === 'revealed');

const revenue = (botName: string, seed = 1): number => {
  const { lines } = play(RULES, { layout: layout('collector'), bot: bot(botName), days: 180, seed, users: 1000 });
  return Number(lines.find(l => l.startsWith('revenue: '))!.slice('revenue: '.length));
};

const row = (needs: SegmentRow['needs']): SegmentRow => ({ name: 'seg', size: 100, needs, price: 10, patience: 0.5, appetite: 3 });
const feature = (need: number, fit: number, value?: number): Feature => ({ id: need, need, fit, quality: 1, upkeep: 0, ...(value === undefined ? {} : { value }) });

describe('a feature carries what its request was worth', () => {
  test('a thin slice answers a thin share of its need, slices add up to the need’s breadth, and a feature built from no request answers in full', () => {
    const one = row([{ need: 0, value: 1, minimum: true }]);
    expect(fitOf(one, [feature(0, 1)])).toBe(1);
    expect(fitOf(one, [feature(0, 1, 0.3)])).toBeCloseTo(0.3 / BREADTH, 9);
    expect(fitOf(one, [feature(0, 1, 0.3), feature(0, 0.5, 0.6)])).toBeCloseTo((0.3 + 0.3) / BREADTH, 9);
    expect(fitOf(one, [feature(0, 1, 1), feature(0, 1, 1), feature(0, 1, 1), feature(0, 1, 1)])).toBe(1);
    expect(fitOf(one, [feature(0, 0.8), feature(0, 1, 0.3)])).toBe(0.8);
  });

  test('every minimum need still needs a feature that fits it at all', () => {
    const two = row([
      { need: 0, value: 1, minimum: true },
      { need: 1, value: 1, minimum: true },
    ]);
    expect(fitOf(two, [feature(0, 1, 1)])).toBe(0);
    expect(fitOf(two, [feature(0, 1, 1), feature(1, 1, 0.05)])).toBeGreaterThan(0);
  });

  test('the features a run ships from requests carry their value into the market, and the mean of it is hidden truth', () => {
    const run = played('loudest-first', 60);
    const built = read(run)['value of requests built'];
    expect(read(run).features).toBeGreaterThan(0);
    expect(built).toBeGreaterThan(0);
    expect(built).toBeLessThanOrEqual(1);
    expect(seenReadings(played('loudest-first', 60).world).map(r => r.key)).not.toContain('value of requests built');
  });
});

describe('the true value of a shipped feature is a reading in the market group', () => {
  test('with no sensor placed no value is ever revealed, however long the feature has been live', () => {
    const run = played('loudest-first', 90, Infinity);
    expect(read(run).features).toBeGreaterThan(0);
    expect(read(run)['values revealed']).toBe(0);
    expect(revealed(run)).toEqual([]);
    expect(revealedValues(run.world)).toEqual([]);
  });

  test('with analytics placed from the start a value shows only once the set days have passed since its feature shipped', () => {
    const run = played('loudest-first', 90);
    const first = Math.min(...run.world.log.events.filter(e => e.kind === 'deploy' && e.data.op === 'live').map(e => day(e.t)));
    expect(revealed(run).length).toBeGreaterThan(0);
    for (const event of revealed(run)) expect(day(event.t)).toBeGreaterThanOrEqual(first + MARKET.revealDays);
    expect(revealedValues(run.world).map(r => r.id)).toEqual(revealed(run).map(e => e.data.id as number));
    expect(read(run)['values revealed']).toBe(revealed(run).length);
    expect(seenReadings(run.world).map(r => r.key)).toContain('values revealed');
  });

  test('a sensor placed late starts the count late, for features already live', () => {
    const late = played('loudest-first', 90, 40);
    expect(revealed(late).length).toBeGreaterThan(0);
    // The day it is placed on counts as the first of the days.
    for (const event of revealed(late)) expect(day(event.t)).toBeGreaterThanOrEqual(40 + MARKET.revealDays - 1);
  });

  test('a revealed value is the request’s value off by no more than the sensor’s noise, to two decimals', () => {
    const run = played('loudest-first', 90);
    const truth = new Map(revealed(run).map(e => [e.data.id as number, e.data.value as number]));
    const { noise } = run.world.rules.parts.get('analytics')!;
    expect(noise).toBeGreaterThan(0);
    for (const { id, value } of revealedValues(run.world)) {
      expect(Math.abs(value - truth.get(id)!)).toBeLessThanOrEqual(noise * truth.get(id)! + 0.005);
    }
  });
});

describe('the bots that build from requests', () => {
  test('they place the same parts and write the same number of tickets, so only their pick differs', () => {
    const loud = played('loudest-first', 40);
    const led = played('value-led', 40);
    const kinds = (run: Run) => [...run.world.parts.values()].map(p => p.kind).sort();
    expect(kinds(led)).toEqual(kinds(loud));
    expect(read(led).features).toBe(read(loud).features);
  });

  test('value-led builds requests worth more, on average, than loudest-first does', () => {
    const loud = played('loudest-first', 120);
    const led = played('value-led', 120);
    expect(read(led)['value of requests built'] as number).toBeGreaterThan(read(loud)['value of requests built'] as number);
  }, 20000);

  test('on the same seed building by revealed value earns more than building by what seems wanted', () => {
    expect(revenue('value-led')).toBeGreaterThan(revenue('loudest-first'));
  }, 20000);
});
