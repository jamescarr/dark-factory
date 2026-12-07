import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { ALONE } from '../../src/engine/ceiling';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { digitalTwin } from '../../src/engine/parts/digital-twin';
import { staging } from '../../src/engine/parts/staging';
import { unitTests } from '../../src/engine/parts/unit-tests';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { ledgerSystem, LEDGER, type LedgerTuning } from '../../src/engine/systems/ledger';
import { checkScale, scaleOf, type ScaleRow } from '../../src/engine/systems/scale';
import { cost } from '../../src/engine/money';
import { emit } from '../../src/engine/world';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

/** Cloud steps up at 100 and 1000 users; support starts at 250. Numbers only. */
const table: readonly ScaleRow[] = [
  { account: 'cloud', measure: 'users', from: 100, perMonth: 300 },
  { account: 'cloud', measure: 'users', from: 1000, perMonth: 900 },
  { account: 'support', measure: 'users', from: 250, perMonth: 150 },
];

/** Plenty of cash, no overhead and no credits, so every bill comes from cash. */
const quiet: LedgerTuning = { ...LEDGER, cash: 100000, overheadPerMonth: 0, tokenCredit: 0, cloudCredit: 0, ciCredit: 0 };

const rulesOf = (ledger: Partial<LedgerTuning> = {}, rows: readonly ScaleRow[] = table) =>
  makeRules({ parts: [unitTests, staging, digitalTwin], systems: [ledgerSystem({ ...quiet, ...ledger }), scaleOf(rows)], acts: [] });

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
/** The market announces each segment's subscriber count; the scale system reads them from here. */
const count = (run: Run, segment: string, n: number) => emit(run.world, 'subscribers', { segment, count: n });
/** Dollars billed on `scale`, keyed by `day.account`. */
const billed = (run: Run) =>
  Object.fromEntries(
    run.world.log.events
      .filter(e => e.kind === 'cost' && e.data.source === 'scale')
      .map(e => [`${e.t / DAY}.${e.data.account}`, e.data.amount]),
  );

describe('costs that arrive with scale', () => {
  test('nothing bills below the first threshold', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 99);
    runTo(run, 3 * DAY);
    expect(billed(run)).toEqual({});
  });

  test('a step bills one thirtieth of its monthly rate each day, from the day it is crossed', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 100);
    runTo(run, 2 * DAY);
    expect(billed(run)).toEqual({ '0.cloud': 10, '1.cloud': 10 });
  });

  test('users are the subscribers of every segment together', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 60);
    count(run, 'b', 50);
    runTo(run, DAY);
    expect(billed(run)).toEqual({ '0.cloud': 10 });
  });

  test('a falling count drops back to the step below it', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 1000);
    runTo(run, DAY);
    count(run, 'a', 900);
    runTo(run, 2 * DAY);
    expect(billed(run)).toEqual({ '0.cloud': 30, '0.support': 5, '1.cloud': 10, '1.support': 5 });
  });

  test('the reading shows the monthly rate in force for the current users', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 1000);
    runTo(run, DAY);
    expect(read(run)['scale costs']).toBe(1050);
  });

  test('cloud bills draw cloud credits first, and the rest comes from cash', () => {
    const run = new Run(rulesOf({ cloudCredit: 15 }), 1);
    count(run, 'a', 100);
    runTo(run, 2 * DAY);
    expect(read(run)).toMatchObject({ 'cloud credits': 0, balance: 99995 });
  });

  test('burn by month rises in steps as users cross each threshold at a month start', () => {
    const run = new Run(rulesOf(), 1);
    count(run, 'a', 100);
    runTo(run, MONTH);
    count(run, 'a', 1000);
    runTo(run, 3 * MONTH - 1);
    expect(read(run)['burn by month']).toBe('300, 1050, 1050');
  });

  test('a table with a row that cannot be played is refused', () => {
    expect(() => checkScale({ account: 'cloud', measure: 'users', from: 1.5, perMonth: 10 })).toThrow('from is a whole number');
    expect(() => checkScale({ account: 'cloud', measure: 'users', from: 100, perMonth: 0 })).toThrow('perMonth is above 0');
    expect(() => checkScale({ account: 'cloud', measure: 'visits' as 'users', from: 100, perMonth: 5 })).toThrow('measure is one the system counts');
    expect(() => scaleOf([table[0]!, { account: 'cloud', measure: 'users', from: 100, perMonth: 5 }])).toThrow('two rows start at 100');
    expect(() => scaleOf([table[0]!, { account: 'cloud', measure: 'environments', from: 100, perMonth: 5 }])).not.toThrow();
  });

  test('the shipped ship-fit factory shows a rising burn by month across a year', () => {
    const { lines } = play(RULES, {
      layout: LAYOUTS.find(l => l.name === 'ship-fit')!,
      bot: BOTS.find(b => b.name === 'idle')!,
      days: 360,
      seed: 1,
      deck: false,
    });
    const prefix = 'burn by month: ';
    const burn = lines.find(l => l.startsWith(prefix))!.slice(prefix.length).split(', ').map(Number);
    // Twelve full months, and month 12 has just begun, with nothing billed yet.
    expect(burn).toHaveLength(13);
    expect(burn[11]!).toBeGreaterThan(burn[0]!);
  });

  describe('free tiers have cliffs', () => {
    const ci: readonly ScaleRow[] = [{ account: 'ci', measure: 'ci minutes', from: 100, perMonth: 300 }];
    const envs: readonly ScaleRow[] = [{ account: 'cloud', measure: 'environments', from: 2, perMonth: 300 }];
    const sensorBill: readonly ScaleRow[] = [{ account: 'cloud', measure: 'sensor bill', from: 300, perMonth: 250 }];

    /** A part that bills `ci` starts `minutes` of work now: the work and the event a run's start makes. */
    const startCi = (run: Run, part: number, minutes: number) => {
      const item = run.world.nextItemId++;
      const { world } = run;
      world.stations.get(part)!.work.push({ item, start: world.t, until: world.t + minutes, effort: 1, clarity: 1, round: 1, reach: 1, advice: 0, context: 0, burden: 1, aid: 0, session: ALONE });
      emit(world, 'item', { op: 'started', id: item, part, tokens: 0 });
    };
    const place = (run: Run, kind: string) => run.submit({ type: 'place', kind, x: 0, y: 0 });

    test('CI minutes are free up to the tier and bill from the day after they reach it', () => {
      const under = new Run(rulesOf({}, ci), 1);
      under.submit({ type: 'open' });
      place(under, 'unit tests');
      startCi(under, 1, 99);
      runTo(under, 3 * DAY);
      expect(billed(under)).toEqual({});

      const run = new Run(rulesOf({}, ci), 1);
      run.submit({ type: 'open' });
      place(run, 'unit tests');
      startCi(run, 1, 100);
      runTo(run, 3 * DAY);
      expect(billed(run)).toEqual({ '1.ci': 10, '2.ci': 10 });
    });

    test('CI minutes count the 30 days before today, so the bill ends when they have passed out of it', () => {
      const run = new Run(rulesOf({}, ci), 1);
      run.submit({ type: 'open' });
      place(run, 'unit tests');
      startCi(run, 1, 100);
      runTo(run, 33 * DAY);
      const days = Object.keys(billed(run)).map(key => Number.parseInt(key, 10));
      expect(days[0]).toBe(1);
      expect(days[days.length - 1]).toBe(30);
    });

    test('burn by month steps up in the month CI use has crossed its free tier', () => {
      const run = new Run(rulesOf({}, ci), 1);
      run.submit({ type: 'open' });
      place(run, 'unit tests');
      runTo(run, 29 * DAY);
      startCi(run, 1, 100);
      runTo(run, 2 * MONTH - 1);
      // The part's rent is 20 a month; the other 300 is the step.
      expect(read(run)['burn by month']).toBe('20, 320');
    });

    test('the second environment crosses the free tier, and removing it drops the bill again', () => {
      const run = new Run(rulesOf({}, envs), 1);
      run.submit({ type: 'open' });
      place(run, 'staging');
      runTo(run, 2 * DAY);
      expect(billed(run)).toEqual({});
      place(run, 'digital twin');
      runTo(run, 4 * DAY);
      expect(billed(run)).toEqual({ '2.cloud': 10, '3.cloud': 10 });
      run.submit({ type: 'remove', id: 2 });
      runTo(run, 6 * DAY);
      expect(Object.keys(billed(run))).toEqual(['2.cloud', '3.cloud']);
      expect(read(run)['scale costs']).toBe(0);
    });

    test('a gate that takes no release is not an environment', () => {
      const run = new Run(rulesOf({}, envs), 1);
      run.submit({ type: 'open' });
      place(run, 'unit tests');
      place(run, 'unit tests');
      place(run, 'unit tests');
      runTo(run, 2 * DAY);
      expect(billed(run)).toEqual({});
    });

    test('sensor bills are free up to the tier and step up once a month of them passes it', () => {
      const run = new Run(rulesOf({}, sensorBill), 1);
      cost(run.world, 'cloud', 299, 'sensors');
      runTo(run, 2 * DAY);
      expect(billed(run)).toEqual({});
      cost(run.world, 'cloud', 1, 'sensors');
      cost(run.world, 'cloud', 500, 'other');
      runTo(run, 4 * DAY);
      expect(billed(run)).toEqual({ '3.cloud': 250 / CLOCK.daysPerMonth });
    });
  });
});
