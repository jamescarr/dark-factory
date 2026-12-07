import { describe, expect, test } from 'bun:test';
import type { Act } from '../../src/engine/act';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { cost } from '../../src/engine/money';
import { partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { ledgerSystem, LEDGER, type LedgerTuning } from '../../src/engine/systems/ledger';
import { sell } from './fixture';

const DAY = 1440;

const small: LedgerTuning = {
  cash: 1000,
  leanCash: 500,
  flushCash: 2000,
  overheadPerMonth: 0,
  tokenCredit: 0,
  cloudCredit: 0,
  ciCredit: 0,
  creditDays: 2,
};

/** A part that carries rent, and an act that bills any account. Numbers only. */
const shed = partRow({ kind: 'shed', role: 'worker', rent: 300 });
const spend: Act = {
  name: 'spend',
  refuses: (_world, args) => (typeof args.account === 'string' && typeof args.amount === 'number' && args.amount > 0 ? null : REASONS.notGivenWhatItNeeds),
  minutes: () => 1,
  apply: (world, args) => cost(world, args.account as string, args.amount as number, 'spend'),
};

const rulesWith = (tuning: Partial<LedgerTuning>) =>
  makeRules({ parts: [shed], systems: [ledgerSystem({ ...small, ...tuning })], acts: [sell, spend] });

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
/** An act takes a minute of the hand's time, so it lands on the next step. */
const act = (run: Run, name: string, args: Record<string, string | number>) => {
  expect(run.submit({ type: 'act', act: name, args })).toBe(true);
  run.step();
};
const bill = (run: Run, account: string, amount: number) => act(run, 'spend', { account, amount });

describe('burn by month', () => {
  test('keeps the cash out of each calendar month, and reads none before the first step', () => {
    const run = new Run(rulesWith({ overheadPerMonth: 300 }), 1);
    expect(read(run)['burn by month']).toBe('none');
    runTo(run, 30 * DAY + 1);
    bill(run, 'cloud', 40);
    runTo(run, 60 * DAY + 1);
    expect(read(run)['burn by month']).toBe('300, 340, 10');
  });
});

describe('overhead and burn', () => {
  test('overhead bills every day in whole dollars, and any 30 days in a row add up to the month', () => {
    const run = new Run(rulesWith({ overheadPerMonth: 100 }), 1);
    runTo(run, 90 * DAY);
    const bills = run.world.log.events.filter(e => e.kind === 'cost' && e.data.account === 'overhead').map(e => e.data.amount as number);
    expect(bills.length).toBe(90);
    expect(bills.every(Number.isInteger)).toBe(true);
    for (let from = 0; from + 30 <= bills.length; from++) {
      expect(bills.slice(from, from + 30).reduce((sum, amount) => sum + amount, 0)).toBe(100);
    }
  });

  test('a run younger than a month reads burn as a 30-day rate', () => {
    const run = new Run(rulesWith({ overheadPerMonth: 300 }), 1);
    expect(read(run)).toMatchObject({ burn: 0, runway: Infinity });
    run.step();
    expect(read(run).burn).toBe(300);
    runTo(run, 10 * DAY + 1);
    expect(read(run).burn).toBe(300);
    bill(run, 'cloud', 40);
    // Eleven days billed 110 of overhead and 40 more: 150 over 11 days is 409 over 30.
    expect(read(run).burn).toBe(409);
  });

  test('on the shipped rules an idle run on the empty layout burns the overhead on every day and never reads an unbounded runway', () => {
    const run = new Run(RULES, 1);
    for (let day = 1; day <= 90; day++) {
      runTo(run, day * DAY);
      const { burn, runway } = read(run);
      expect(Math.abs((burn as number) - LEDGER.overheadPerMonth)).toBeLessThanOrEqual(LEDGER.overheadPerMonth * 0.05);
      expect(Number.isFinite(runway as number)).toBe(true);
    }
  });
});

describe('ledger', () => {
  test('a run in which nothing is ever done goes broke on overhead alone', () => {
    const run = new Run(rulesWith({ cash: 1000, overheadPerMonth: 300 }), 1);
    runTo(run, 200 * DAY);
    // Ten dollars a day: the bills on days 0 to 99 leave nothing, and the one on day 100 ends the run.
    expect(run.world.ended).toBe('out of cash');
    expect(read(run)).toMatchObject({ ended: 'out of cash', balance: -10, day: 100, runway: 0 });
    expect(run.world.log.events.filter(e => e.kind === 'cost').map(e => e.t)).toEqual(Array.from({ length: 101 }, (_, day) => day * DAY));
    expect(run.world.log.events.filter(e => e.kind === 'end').length).toBe(1);
  });

  test('an ended run does not move, refuses inputs and replays; a save past its end does not restore', () => {
    const rules = rulesWith({ cash: 500, overheadPerMonth: 300 });
    const run = new Run(rules, 1);
    runTo(run, 90 * DAY);
    const { digest, t } = { digest: run.digest, t: run.world.t };
    expect(run.world.ended).toBe('out of cash');
    expect(t).toBe(50 * DAY + 1);

    runTo(run, 120 * DAY);
    run.step();
    expect(run.world.t).toBe(t);
    expect(run.submit({ type: 'place', kind: 'shed', x: 0, y: 0 })).toBe(false);
    expect(run.submit({ type: 'act', act: 'sell', args: { amount: 5 } })).toBe(false);
    expect(run.digest).toBe(digest);

    const again = restore(rules, parseSave(JSON.stringify(run.save()))!);
    expect(again?.digest).toBe(digest);
    expect(restore(rules, { ...run.save(), t: t + 100 })).toBeNull();
    expect(restore(rules, { ...run.save(), inputs: [{ t: t + 5, command: { type: 'place', kind: 'shed', x: 0, y: 0 } }], t: t + 5 })).toBeNull();
  });

  test('credits pay first, the rest comes from cash, and cash-only accounts never touch them', () => {
    const run = new Run(rulesWith({ tokenCredit: 50, cloudCredit: 20 }), 1);
    bill(run, 'tokens', 30);
    expect(read(run)).toMatchObject({ balance: 1000, 'model credits': 20 });
    bill(run, 'tokens', 30);
    expect(read(run)).toMatchObject({ balance: 990, 'model credits': 0, 'cloud credits': 20 });
    bill(run, 'rent', 5);
    bill(run, 'cloud', 8);
    expect(read(run)).toMatchObject({ balance: 985, 'cloud credits': 12 });
  });

  test('credits lapse: a cost after the last credit day comes from cash and the reading is zero', () => {
    const run = new Run(rulesWith({ tokenCredit: 50 }), 1);
    runTo(run, 2 * DAY - 1);
    expect(read(run)['model credits']).toBe(50);
    runTo(run, 2 * DAY);
    expect(read(run)['model credits']).toBe(0);
    bill(run, 'tokens', 10);
    expect(read(run).balance).toBe(990);
  });

  test('rent bills every day for each placed part and stops when the part goes', () => {
    const run = new Run(rulesWith({}), 1);
    expect(run.submit({ type: 'place', kind: 'shed', x: 0, y: 0 })).toBe(true);
    expect(run.submit({ type: 'place', kind: 'shed', x: 1, y: 0 })).toBe(true);
    runTo(run, 3 * DAY);
    // 300 a month is 10 a day for each of two parts, on days 0, 1 and 2.
    expect(read(run).balance).toBe(1000 - 60);
    expect(run.submit({ type: 'remove', id: 1 })).toBe(true);
    runTo(run, 6 * DAY);
    expect(read(run).balance).toBe(1000 - 60 - 30);
    expect(run.world.log.events.filter(e => e.data.account === 'rent').every(e => e.data.source === 'ledger')).toBe(true);
  });

  test('runway is cash over net monthly burn, and revenue shortens the burn', () => {
    const run = new Run(rulesWith({ overheadPerMonth: 300 }), 1);
    run.step();
    expect(read(run)).toMatchObject({ balance: 990, burn: 300, runway: 3.3 });
    act(run, 'sell', { amount: 4 });
    expect(read(run)).toMatchObject({ balance: 994, burn: 180, runway: 5.5 });
    act(run, 'sell', { amount: 6 });
    expect(read(run)).toMatchObject({ balance: 1000, burn: 0, runway: Infinity });
  });

  test('burn is the trailing month, so an old bill leaves it', () => {
    const run = new Run(rulesWith({ overheadPerMonth: 300 }), 1);
    runTo(run, 29 * DAY + 1);
    expect(read(run).burn).toBe(300);
    bill(run, 'cloud', 40);
    expect(read(run).burn).toBe(340);
    runTo(run, 30 * DAY + 1);
    // Day 30 bills overhead again, and day 0 has left the window.
    expect(read(run).burn).toBe(340);
    runTo(run, 59 * DAY + 1);
    expect(read(run).burn).toBe(300);
  });

  test('the shipped rules end an idle run out of cash well inside two years, and replay it', () => {
    const layout = LAYOUTS.find(l => l.name === 'empty')!;
    const bot = BOTS.find(b => b.name === 'idle')!;
    const dayOf = (lines: string[]) => Number(lines.find(l => l.startsWith('day: '))!.slice(5));
    // With the deck off nothing but overhead bills: the starting cash over the monthly overhead, in whole months.
    const alone = play(RULES, { layout, bot, days: 720, seed: 1, deck: false });
    expect(alone.lines).toContain('ended: out of cash');
    expect(dayOf(alone.lines)).toBe(Math.floor(LEDGER.cash / LEDGER.overheadPerMonth) * 30);
    expect(alone.replayMatches).toBe(true);
    // With the deck on, a cost spike nobody answers keeps billing, so the money goes sooner.
    const dealt = play(RULES, { layout, bot, days: 720, seed: 1 });
    expect(dealt.lines).toContain('ended: out of cash');
    expect(dayOf(dealt.lines)).toBeLessThan(dayOf(alone.lines));
    expect(dealt.replayMatches).toBe(true);
  });
});
