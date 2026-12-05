import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { fundingSystem, type FundingTuning } from '../../src/engine/systems/funding';
import { ledgerSystem, LEDGER, type LedgerTuning } from '../../src/engine/systems/ledger';
import { emit } from '../../src/engine/world';
import { sell } from './fixture';

const DAY = CLOCK.minutesPerDay;

/** Round one: 100 subscribers and 50 revenue by day 10; each round after is twice the last. Numbers only. */
const small: FundingTuning = { cash: 500, days: 10, subscribers: 100, revenue: 50, step: 2 };
const quiet: LedgerTuning = { ...LEDGER, cash: 1000, overheadPerMonth: 0, tokenCredit: 0, cloudCredit: 0, ciCredit: 0 };

const rulesWith = (tuning: Partial<FundingTuning> = {}) =>
  makeRules({ parts: [], systems: [ledgerSystem(quiet), fundingSystem({ ...small, ...tuning })], acts: [sell] });

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
/** An input that must be accepted, then one minute of play. */
const accepted = (run: Run, command: Parameters<Run['submit']>[0]) => {
  expect(run.submit(command)).toBe(true);
  run.step();
};
/** The market announces each segment's subscriber count; the funding system reads them from here. */
const subscribers = (run: Run, n: number) => emit(run.world, 'subscribers', { segment: 'a', count: n });
const outcomes = (run: Run) => run.world.log.events.filter(e => e.kind === 'round').map(e => e.data.outcome);

describe('funding rounds', () => {
  test('a raise adds its cash to the balance, not to revenue, and sets the targets for its date', () => {
    const run = new Run(rulesWith(), 1);
    accepted(run, { type: 'raise' });
    expect(run.world.money.revenue).toBe(0);
    expect(read(run)).toMatchObject({
      balance: 1500,
      'round targets': '100 subscribers, 50 revenue, day 10',
      rounds: '1 raised, 0 refused',
      funding: 'waiting',
    });
  });

  test('a raise while a round is open is not an input', () => {
    const run = new Run(rulesWith(), 1);
    accepted(run, { type: 'raise' });
    const { digest, inputs } = { digest: run.digest, inputs: run.inputs.length };
    expect(run.submit({ type: 'raise' })).toBe(false);
    expect({ digest: run.digest, inputs: run.inputs.length }).toEqual({ digest, inputs });
  });

  test('targets met on their date open the next raise, which doubles cash and targets', () => {
    const run = new Run(rulesWith(), 1);
    accepted(run, { type: 'raise' });
    subscribers(run, 100);
    accepted(run, { type: 'act', act: 'sell', args: { amount: 50 } });
    runTo(run, 10 * DAY + 1);
    expect(outcomes(run)).toEqual(['raised', 'met']);
    accepted(run, { type: 'raise' });
    expect(read(run)).toMatchObject({
      rounds: '2 raised, 0 refused',
      'round targets': '200 subscribers, 100 revenue, day 20',
      balance: 2550,
    });
  });

  test('one target alone is a miss: the round closes and the next raise is refused and counted', () => {
    const run = new Run(rulesWith(), 1);
    accepted(run, { type: 'raise' });
    subscribers(run, 100);
    runTo(run, 10 * DAY + 1);
    expect(outcomes(run)).toEqual(['raised', 'missed']);
    const balance = read(run).balance;
    accepted(run, { type: 'raise' });
    expect(read(run)).toMatchObject({ rounds: '1 raised, 1 refused', funding: 'closed', balance });
    accepted(run, { type: 'raise' });
    expect(read(run)).toMatchObject({ rounds: '1 raised, 2 refused', balance });
  });

  test('revenue taken in before a raise does not count toward its targets', () => {
    const run = new Run(rulesWith(), 1);
    accepted(run, { type: 'act', act: 'sell', args: { amount: 50 } });
    accepted(run, { type: 'raise' });
    subscribers(run, 100);
    runTo(run, 10 * DAY + 2);
    expect(outcomes(run)).toEqual(['raised', 'missed']);
  });

  test('a save with a refused raise replays to the same digest and readings', () => {
    const rules = rulesWith();
    const run = new Run(rules, 1);
    accepted(run, { type: 'raise' });
    runTo(run, 10 * DAY + 1);
    accepted(run, { type: 'raise' });
    runTo(run, 12 * DAY);
    const again = restore(rules, parseSave(JSON.stringify(run.save()))!);
    expect(again?.digest).toBe(run.digest);
    expect(read(again!)).toEqual(read(run));
  });

  test('rules without a funding system refuse the input', () => {
    const run = new Run(makeRules({ parts: [], systems: [ledgerSystem(quiet)], acts: [] }), 1);
    expect(run.submit({ type: 'raise' })).toBe(false);
    expect(run.inputs.length).toBe(0);
  });

  test('the raiser bot raises twice on the shipped rules and ships nothing', () => {
    const { lines, replayMatches } = play(RULES, {
      layout: LAYOUTS.find(layout => layout.name === 'empty')!,
      bot: BOTS.find(bot => bot.name === 'raiser')!,
      days: 360,
      seed: 1,
    });
    expect(lines).toContain('rounds: 1 raised, 1 refused');
    expect(replayMatches).toBe(true);
  });
});
