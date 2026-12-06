import { describe, expect, test } from 'bun:test';
import type { Act } from '../../src/engine/act';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { cost } from '../../src/engine/money';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { scores } from '../../src/engine/scores';
import { ledgerSystem, LEDGER, type LedgerTuning } from '../../src/engine/systems/ledger';
import { sell, shipper } from './fixture';

const DAY = CLOCK.minutesPerDay;

/** Plenty of cash, no overhead and no credits unless a test gives some. */
const quiet: LedgerTuning = { ...LEDGER, cash: 100000, overheadPerMonth: 0, tokenCredit: 0, cloudCredit: 0, ciCredit: 0 };

/** Bills `amount` on `account`, as a part's work does. Numbers only. */
const spend: Act = {
  name: 'spend',
  refuses: (_world, args) => (typeof args.account === 'string' && typeof args.amount === 'number' && args.amount > 0 ? null : REASONS.notGivenWhatItNeeds),
  minutes: () => 1,
  apply: (world, args) => cost(world, args.account as string, args.amount as number, 'spend'),
};

const withLedger = (tuning: Partial<LedgerTuning> = {}) =>
  makeRules({ parts: [], systems: [ledgerSystem({ ...quiet, ...tuning })], acts: [sell, spend] });
const withoutLedger = () => makeRules({ parts: [], systems: [], acts: [sell, spend] });
/** A release goes live every day, so a day with no act is a dark day. */
const shipping = () => makeRules({ parts: [], systems: [shipper()], acts: [sell, spend] });

/** Issues one act and lets the hand finish it on the next minute. */
function act(run: Run, name: string, args: Record<string, string | number>) {
  expect(run.submit({ type: 'act', act: name, args })).toBe(true);
  run.step();
}
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const score = (run: Run) => Object.fromEntries(scores(run.world).map(s => [s.key, s.value]));
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));

describe("the run's scores", () => {
  test('the longest dark run is the most days between acts', () => {
    const run = new Run(shipping(), 1);
    act(run, 'sell', { amount: 10 });
    runTo(run, 4 * DAY);
    act(run, 'sell', { amount: 10 });
    runTo(run, 6 * DAY);
    expect(score(run)['longest run of dark days']).toBe(3);
  });

  test('an open run of dark days takes over once it is longer than every closed one', () => {
    const run = new Run(shipping(), 1);
    act(run, 'sell', { amount: 10 });
    runTo(run, 4 * DAY);
    act(run, 'sell', { amount: 10 });
    runTo(run, 9 * DAY);
    expect(score(run)['longest run of dark days']).toBe(4);
  });

  test('days before the first act are dark when a release went live on them', () => {
    const run = new Run(shipping(), 1);
    runTo(run, 2 * DAY);
    expect(score(run)['longest run of dark days']).toBe(2);
    act(run, 'sell', { amount: 10 });
    runTo(run, 3 * DAY);
    expect(score(run)['longest run of dark days']).toBe(2);
  });

  test('days with no release are not dark, however long the player is away', () => {
    const run = new Run(withoutLedger(), 1);
    act(run, 'sell', { amount: 10 });
    runTo(run, 9 * DAY);
    expect(score(run)['longest run of dark days']).toBe(0);
  });

  test('margin is the share of revenue left after every cost', () => {
    const run = new Run(withLedger(), 1);
    act(run, 'sell', { amount: 100 });
    act(run, 'spend', { account: 'tokens', amount: 25 });
    act(run, 'spend', { account: 'cloud', amount: 25 });
    expect(score(run).margin).toBe('50%');
  });

  test('token spend per revenue dollar counts tokens a credit paid for', () => {
    const run = new Run(withLedger({ tokenCredit: 1000 }), 1);
    act(run, 'sell', { amount: 100 });
    act(run, 'spend', { account: 'tokens', amount: 25 });
    expect(read(run)['model credits']).toBe(975);
    expect(score(run)['token spend per revenue dollar']).toBe(0.25);
  });

  test('margin and token spend read none until there is revenue', () => {
    const run = new Run(withLedger(), 1);
    act(run, 'spend', { account: 'tokens', amount: 25 });
    expect(score(run)).toMatchObject({ margin: 'none', 'token spend per revenue dollar': 'none' });
  });

  test("months of runway is the ledger's runway reading", () => {
    const run = new Run(withLedger(), 1);
    act(run, 'sell', { amount: 100 });
    act(run, 'spend', { account: 'cloud', amount: 300 });
    runTo(run, 5 * DAY);
    // Cash 99800 over a net burn of 200 in five days, which is 1200 over 30.
    expect(score(run)['months of runway']).toBe(83.2);
    expect(read(run).runway).toBe(83.2);
  });

  test('months of runway reads none without a ledger', () => {
    const run = new Run(withoutLedger(), 1);
    expect(score(run)['months of runway']).toBe('none');
  });

  test('every play summary ends with the four scores, directly before the digest', () => {
    const bot = BOTS.find(b => b.name === 'idle')!;
    for (const layout of LAYOUTS) {
      const { lines } = play(RULES, { layout, bot, days: 2, seed: 1 });
      const digest = lines.findIndex(line => line.startsWith('digest: '));
      expect(lines[digest - 1]!).toMatch(
        /^score: longest run of dark days \d+, months of runway \S+, margin \S+, token spend per revenue dollar \S+$/,
      );
    }
  });
});
