import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { ledgerSystem, LEDGER, type LedgerTuning } from '../../src/engine/systems/ledger';
import { checkScale, scaleOf, type ScaleRow } from '../../src/engine/systems/scale';
import { emit } from '../../src/engine/world';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

/** Cloud steps up at 100 and 1000 users; support starts at 250. Numbers only. */
const table: readonly ScaleRow[] = [
  { account: 'cloud', users: 100, perMonth: 300 },
  { account: 'cloud', users: 1000, perMonth: 900 },
  { account: 'support', users: 250, perMonth: 150 },
];

/** Plenty of cash, no overhead and no credits, so every bill comes from cash. */
const quiet: LedgerTuning = { ...LEDGER, cash: 100000, overheadPerMonth: 0, tokenCredit: 0, cloudCredit: 0, ciCredit: 0 };

const rulesOf = (ledger: Partial<LedgerTuning> = {}, rows: readonly ScaleRow[] = table) =>
  makeRules({ parts: [], systems: [ledgerSystem({ ...quiet, ...ledger }), scaleOf(rows)], acts: [] });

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
    expect(() => checkScale({ account: 'cloud', users: 1.5, perMonth: 10 })).toThrow('users is a whole number');
    expect(() => checkScale({ account: 'cloud', users: 100, perMonth: 0 })).toThrow('perMonth is above 0');
    expect(() => scaleOf([table[0]!, { account: 'cloud', users: 100, perMonth: 5 }])).toThrow('two rows start at 100');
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
});
