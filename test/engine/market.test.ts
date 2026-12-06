import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Change } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkSegment, defectsOf, fitOf, NEEDS, type Feature, type SegmentRow } from '../../src/engine/market';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { SEGMENTS } from '../../src/engine/segments';
import { deploy } from '../../src/engine/systems/deploy';
import { flow } from '../../src/engine/systems/flow';
import { MARKET, marketOf, type MarketTuning } from '../../src/engine/systems/market';
import { emit } from '../../src/engine/world';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

/** A small segment: two minimum needs, one other. */
const small: SegmentRow = {
  name: 'small',
  size: 50,
  needs: [
    { need: 0, value: 1, minimum: true },
    { need: 1, value: 1, minimum: true },
    { need: 2, value: 0.5, minimum: false },
  ],
  price: 10,
  patience: 0.1,
  appetite: 3,
};

/** Every step takes a day, so a stage of the funnel is a day, and nobody leaves or forgets on their own. */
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

/** `small` with a promise of uptime: 10 outage minutes a month, and each minute past that refunds a hundredth of a month's bill. */
const promised: SegmentRow = { ...small, sla: { minutes: 10, refundPerMinute: 0.01 } };

const rulesOf = (rows: readonly SegmentRow[], tuning: MarketTuning = MARKET) =>
  makeRules({
    parts: ['fixture', 'deploy', 'merge', 'production'].map(kind => RULES.parts.get(kind)!),
    systems: [deploy, flow, marketOf(rows, tuning)],
    acts: [],
  });

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

interface Shipped {
  need?: number;
  merged?: boolean;
  correctness?: number;
  fit?: number;
  maintainability?: number;
}

/** Per run, the deploy part that ships what `ship` makes; a deploy and a production are placed the first time. */
const depots = new WeakMap<Run, number>();

function depot(run: Run): number {
  let id = depots.get(run);
  if (id === undefined) {
    id = run.world.nextPartId;
    send(
      run,
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: id, fromPort: 'done', to: id + 1, toPort: 'in' },
    );
    depots.set(run, id);
  }
  return id;
}

/** Places a fixture that makes one change, which counts as merged unless told otherwise, and sends it to the run's deploy. */
function ship(run: Run, { need, merged = true, ...quality }: Shipped = {}) {
  const to = depot(run);
  const id = run.world.nextPartId;
  const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
  send(run, { type: 'place', kind: 'fixture', x: 0, y: id * 160 }, set('item', 1), set('count', 1));
  if (need !== undefined) send(run, set('need', need));
  if (merged) send(run, set('merged', 1));
  // A fixture's quality settings start at 1, and a setting set to its current value is refused.
  for (const [field, value] of Object.entries(quality)) if (value !== 1) send(run, set(field, value));
  send(run, { type: 'wire', from: id, fromPort: 'changes', to, toPort: 'in' });
}

function layoutRun(name: string, rules = RULES, seed = 1): Run {
  const run = openRun(new Run(rules, seed));
  send(run, { type: 'deck', dealt: false }, ...LAYOUTS.find(l => l.name === name)!.inputs);
  return run;
}

describe('the product and the funnel', () => {
  test('features no segment needs bring no subscribers, however long it runs', () => {
    const { lines, replayMatches } = play(RULES, {
      layout: LAYOUTS.find(l => l.name === 'ship-misfit')!,
      bot: BOTS.find(b => b.name === 'idle')!,
      days: 120,
      seed: 1,
      deck: false,
    });
    expect(lines).toContain('features: 1');
    expect(lines).toContain('subscribers: 0');
    expect(lines).toContain('signed up: 0');
    expect(lines).toContain('revenue: 0');
    expect(replayMatches).toBe(true);
  });

  test('a change nobody deployed is no feature, and a change in two releases counts once', () => {
    const run = openRun(new Run(rulesOf([small], quick), 1));
    const id = run.world.nextPartId;
    const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
    send(run, { type: 'place', kind: 'fixture', x: 0, y: 0 }, set('item', 1), set('count', 1), set('need', 0));
    runTo(run, 2 * DAY);
    expect(read(run).features).toBe(0);
    expect(read(run).deploys).toBe(0);
    const change = [...run.world.items.values()].find((i): i is Change => i.type === 'change')!;
    for (const id of [900, 901]) {
      run.world.items.set(id, { id, type: 'release', changes: [change] });
      emit(run.world, 'deploy', { op: 'live', id, part: 2, changes: 1 });
    }
    expect(read(run).features).toBe(1);
    emit(run.world, 'deploy', { op: 'live', id: 999, part: 2, changes: 1 });
    expect(read(run).features).toBe(1);
  });

  test('a change ships when the release that carries it goes live, and not when the merge part merges it', () => {
    const run = openRun(new Run(rulesOf([small], quick), 1));
    ship(run, { need: 0, merged: false });
    const to = depot(run);
    // The change goes through the merge part instead of straight into the deploy.
    send(run, { type: 'unwire', id: 2 }, { type: 'place', kind: 'merge', x: 240, y: 0 }, { type: 'wire', from: 3, fromPort: 'changes', to: 4, toPort: 'in' });
    send(run, { type: 'wire', from: 4, fromPort: 'done', to, toPort: 'in' });
    while (!events(run, 'item').some(e => e.data.op === 'merged')) run.step();
    expect(read(run).features).toBe(0);
    runTo(run, DAY);
    expect(read(run)).toMatchObject({ features: 1, deploys: 1 });
    const merged = events(run, 'item').find(e => e.data.op === 'merged')!;
    const live = events(run, 'deploy').find(e => e.data.op === 'live')!;
    expect(live.t).toBeGreaterThan(merged.t);
  });

  test('the need a ticket answers survives the run that turns it into a change', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'worker cheap', x: 0, y: 0 },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      { type: 'set', id: 2, setting: 'count', value: 1 },
      { type: 'set', id: 2, setting: 'need', value: 3 },
      { type: 'wire', from: 2, fromPort: 'tickets', to: 1, toPort: 'tickets' },
    );
    runTo(run, DAY);
    const changes = [...run.world.items.values()].filter(i => i.type === 'change');
    expect(changes.map(i => i.need)).toEqual([3]);
  });

  test('nobody signs up until every minimum need is covered, then people come', () => {
    const one = openRun(new Run(rulesOf([small], quick), 1));
    ship(one, { need: 0 });
    ship(one, { need: 2 });
    runTo(one, 60 * DAY);
    expect(read(one)).toMatchObject({ features: 2, subscribers: 0, 'signed up': 0, active: 0 });
    expect(read(one).aware).toBe(50);

    const both = openRun(new Run(rulesOf([small], quick), 1));
    ship(both, { need: 0 });
    ship(both, { need: 1 });
    runTo(both, 60 * DAY);
    expect(read(both).subscribers).toBeGreaterThan(0);
  });

  test('a feature that fits nothing does not cover its need', () => {
    const run = openRun(new Run(rulesOf([small], quick), 1));
    ship(run, { need: 0 });
    ship(run, { need: 1, fit: 0 });
    runTo(run, 60 * DAY);
    expect(read(run).subscribers).toBe(0);
  });

  test('subscribers reach the segment size and never pass it', () => {
    const run = openRun(new Run(rulesOf([small], quick), 1));
    send(run, { type: 'price', value: 0 });
    ship(run, { need: 0 });
    ship(run, { need: 1 });
    ship(run, { need: 2 });
    const seen: number[] = [];
    while (run.world.t < 20 * DAY) {
      run.step();
      if (run.world.t % DAY === 0) seen.push(read(run).subscribers as number);
    }
    expect(Math.max(...seen)).toBe(50);
    expect(seen.at(-1)).toBe(50);
    expect(seen.every(n => n <= 50)).toBe(true);
    expect(Object.values(read(run)).some(v => typeof v === 'number' && Number.isNaN(v))).toBe(false);
  });

  test('the shipped rules: one segment’s minimum needs bring that segment and no other, up to its size', () => {
    const run = layoutRun('ship-fit');
    const hobbyists = SEGMENTS.find(s => s.name === 'hobbyists')!;
    let peak = 0;
    while (run.world.t < 360 * DAY) {
      run.step();
      if (run.world.t % DAY === 0) peak = Math.max(peak, read(run).subscribers as number);
    }
    const counted = events(run, 'subscribers');
    expect(counted.length).toBeGreaterThan(0);
    expect(new Set(counted.map(e => e.data.segment))).toEqual(new Set(['hobbyists']));
    expect(peak).toBeGreaterThan(0);
    expect(peak).toBeLessThanOrEqual(hobbyists.size);
  });

  test('a higher price converts fewer, on the same day of the same factory', () => {
    const at = (price: number) => {
      const run = layoutRun('ship-fit');
      if (price !== 20) send(run, { type: 'price', value: price });
      runTo(run, 90 * DAY);
      return read(run);
    };
    const [low, base, high] = [at(5), at(20), at(60)];
    expect(low.subscribers).toBeGreaterThan(base.subscribers as number);
    expect(base.subscribers).toBeGreaterThan(high.subscribers as number);
    expect(high.subscribers).toBeGreaterThan(0);
  });

  test('defects past a segment’s patience drive subscribers away', () => {
    const churned = (correctness: number) => {
      const run = openRun(new Run(rulesOf([small], { ...quick, churnPerMonth: MARKET.churnPerMonth, defectChurnPerMonth: MARKET.defectChurnPerMonth }), 1));
      ship(run, { need: 0, correctness });
      ship(run, { need: 1, correctness });
      runTo(run, 60 * DAY);
      return read(run);
    };
    const clean = churned(1);
    const buggy = churned(0.2);
    expect(buggy.churned).toBeGreaterThan(clean.churned as number);
    expect(buggy.subscribers).toBeLessThan(clean.subscribers as number);
  });
});

describe('money', () => {
  test('subscribers bill monthly as revenue at the price in force that day', () => {
    const run = openRun(new Run(rulesOf([small], quick), 1));
    send(run, { type: 'price', value: 8 });
    ship(run, { need: 0 });
    ship(run, { need: 1 });
    runTo(run, 2 * MONTH);
    const bills = events(run, 'revenue');
    expect(bills.map(e => e.t)).toEqual([MONTH - 1, 2 * MONTH - 1]);
    const counted = events(run, 'subscribers');
    for (const bill of bills) {
      const count = counted.filter(e => e.t < bill.t).at(-1)!.data.count as number;
      expect(count).toBeGreaterThan(0);
      expect(bill.data).toEqual({ amount: count * 8, source: 'subscriptions' });
    }
    expect(run.world.money.revenue).toBe(bills.reduce((sum, e) => sum + (e.data.amount as number), 0));
  });

  test('a month with no subscribers bills nothing', () => {
    const run = layoutRun('ship-misfit');
    runTo(run, 3 * MONTH);
    expect(events(run, 'revenue')).toEqual([]);
  });

  test('the shipped rules earn revenue from the fitting product', () => {
    const run = layoutRun('ship-fit');
    runTo(run, 120 * DAY);
    expect(read(run).subscribers).toBeGreaterThan(0);
    expect(read(run).revenue).toBeGreaterThan(0);
  });

  test('every feature bills upkeep each day, more for a harder one to maintain', () => {
    const upkeep = (maintainability: number) => {
      const run = openRun(new Run(rulesOf([small]), 1));
      ship(run, { need: 0, maintainability });
      runTo(run, 3 * DAY);
      return events(run, 'cost').filter(e => e.data.account === 'upkeep' && e.data.source === 'product');
    };
    const easy = upkeep(1);
    const hard = upkeep(0);
    expect(easy.map(e => e.t)).toEqual([DAY, 2 * DAY]);
    expect(easy[0]!.data.amount).toBeCloseTo(MARKET.upkeepPerMonth / CLOCK.daysPerMonth, 9);
    expect(hard[0]!.data.amount).toBeCloseTo((2 * MARKET.upkeepPerMonth) / CLOCK.daysPerMonth, 9);
  });

  test('a run with no features bills no upkeep', () => {
    const run = openRun(new Run(rulesOf([small]), 1));
    runTo(run, 5 * DAY);
    expect(events(run, 'cost')).toEqual([]);
  });
});

describe('the SLA', () => {
  const penalties = (row: SegmentRow, outages: readonly { from: number; minutes: number }[]) => {
    const run = openRun(new Run(rulesOf([row], quick), 1));
    ship(run, { need: 0 });
    ship(run, { need: 1 });
    for (const o of outages) {
      runTo(run, o.from);
      send(run, { type: 'outage', from: o.from, minutes: o.minutes });
    }
    runTo(run, 3 * MONTH);
    return { run, bills: events(run, 'cost').filter(e => e.data.account === 'penalty') };
  };

  test('outage minutes past it refund a share of the month’s bill to each subscriber, once the month ends', () => {
    const { run, bills } = penalties(promised, [{ from: MONTH + 10 * DAY, minutes: 60 }]);
    expect(bills.map(e => e.t)).toEqual([2 * MONTH - 1]);
    const count = events(run, 'subscribers').filter(e => e.t < 2 * MONTH - 1).at(-1)!.data.count as number;
    expect(count).toBeGreaterThan(0);
    expect(bills[0]!.data).toEqual({ account: 'penalty', amount: count * 20 * 0.5, source: 'small' });
    expect(read(run).penalties).toBe(count * 10);
  });

  test('a long outage refunds the whole bill and no more, and an outage inside it costs nothing', () => {
    const long = penalties(promised, [{ from: MONTH + DAY, minutes: DAY }]);
    const count = events(long.run, 'subscribers').filter(e => e.t < 2 * MONTH - 1).at(-1)!.data.count as number;
    expect(long.bills.map(e => e.data.amount)).toEqual([count * 20]);
    expect(penalties(promised, [{ from: MONTH + DAY, minutes: 10 }]).bills).toEqual([]);
  });

  test('the minutes of a month are counted for that month alone', () => {
    const { bills } = penalties(promised, [{ from: MONTH - 20, minutes: 8 }, { from: MONTH + 5, minutes: 8 }]);
    expect(bills).toEqual([]);
  });

  test('a segment with no SLA forgives any outage', () => {
    expect(penalties(small, [{ from: MONTH + DAY, minutes: DAY }]).bills).toEqual([]);
  });

  test('a row with an SLA that cannot be kept says why', () => {
    const bad = (sla: SegmentRow['sla']) => () => checkSegment({ ...small, sla });
    expect(bad({ minutes: 0, refundPerMinute: 1 })).not.toThrow();
    expect(bad({ minutes: -1, refundPerMinute: 0.1 })).toThrow('segment small: sla minutes');
    expect(bad({ minutes: Number.POSITIVE_INFINITY, refundPerMinute: 0.1 })).toThrow('sla minutes');
    expect(bad({ minutes: 10, refundPerMinute: 0 })).toThrow('sla refund');
    expect(bad({ minutes: 10, refundPerMinute: 1.5 })).toThrow('sla refund');
  });

  test('the shipped rows: only the enterprise has one', () => {
    expect(SEGMENTS.filter(s => s.sla).map(s => s.name)).toEqual(['enterprise']);
  });

  test('ship-enterprise signs up the hobbyists and the enterprise, and its long outage costs a penalty', () => {
    const { lines, replayMatches } = play(RULES, {
      layout: LAYOUTS.find(l => l.name === 'ship-enterprise')!,
      bot: BOTS.find(b => b.name === 'idle')!,
      days: 360,
      seed: 1,
      deck: false,
    });
    const value = (key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
    const by = Object.fromEntries(value('subscribers by segment').split(', ').map(part => part.split(' ') as [string, string]));
    expect(Number(by.enterprise)).toBeGreaterThan(0);
    expect(Number(by.hobbyists)).toBeGreaterThan(0);
    expect(Number(value('penalties'))).toBeGreaterThan(0);
    expect(replayMatches).toBe(true);
  });
});

describe('the price input', () => {
  test('is refused off its grid, out of range or unchanged, and applied otherwise', () => {
    const run = new Run(rulesOf([small]), 1);
    const price = (value: number): Command => ({ type: 'price', value });
    expect(run.submit(price(20.5))).toBe(false);
    expect(run.submit(price(-1))).toBe(false);
    expect(run.submit(price(1001))).toBe(false);
    expect(run.submit(price(Number.NaN))).toBe(false);
    expect(run.submit(price(20))).toBe(false);
    expect(run.inputs).toEqual([]);
    expect(run.submit(price(35))).toBe(true);
    expect(run.world.price).toBe(35);
    expect(events(run, 'price').map(e => e.data.value)).toEqual([35]);
    expect(read(run).price).toBe(35);
  });

  test('is part of the save: it survives a round trip and replays to the same digest', () => {
    const run = layoutRun('ship-fit');
    runTo(run, 10 * DAY);
    send(run, { type: 'price', value: 45 });
    runTo(run, 40 * DAY);
    send(run, { type: 'price', value: 12 });
    runTo(run, 60 * DAY);
    const saved = parseSave(JSON.stringify(run.save()))!;
    const prices = saved.inputs.flatMap(i => (i.command.type === 'price' ? [[i.t, i.command.value]] : []));
    expect(prices).toEqual([
      [10 * DAY, 45],
      [40 * DAY, 12],
    ]);
    const again = restore(RULES, saved)!;
    expect(again.digest).toBe(run.digest);
    expect(again.world.price).toBe(12);
    expect(parseSave(JSON.stringify({ ...run.save(), inputs: [{ t: 0, command: { type: 'price', value: 'x' } }] }))).toBeNull();
  });

  test('another price is another run', () => {
    const digest = (price: number) => {
      const run = layoutRun('ship-fit');
      send(run, { type: 'price', value: price });
      runTo(run, 30 * DAY);
      return run.digest;
    };
    expect(digest(30)).toBe(digest(30));
    expect(digest(30)).not.toBe(digest(31));
  });
});

describe('segments', () => {
  test('the registry is sorted by name and every row can be played', () => {
    const names = SEGMENTS.map(s => s.name);
    expect(names).toEqual([...names].sort());
    SEGMENTS.forEach(checkSegment);
    expect(() => makeRules({ parts: [], systems: [marketOf(SEGMENTS)], acts: [] })).not.toThrow();
  });

  test('the layouts agree with the rows: ship-fit covers the hobbyists alone, ship-misfit no one', () => {
    const feature = (need: number): Feature => ({ id: need, need, fit: 1, quality: 1, upkeep: 0 });
    const fitting = [feature(0), feature(1)];
    expect(SEGMENTS.filter(s => fitOf(s, fitting) > 0).map(s => s.name)).toEqual(['hobbyists']);
    expect(SEGMENTS.filter(s => fitOf(s, [feature(7)]) > 0)).toEqual([]);
    expect(SEGMENTS.some(s => s.needs.some(n => n.need === 7))).toBe(false);

    const needs = (name: string) => {
      const run = layoutRun(name);
      runTo(run, DAY);
      return events(run, 'item').flatMap(e => (e.data.op === 'made' && e.data.type === 'change' && e.data.need !== undefined ? [e.data.need] : []));
    };
    expect(needs('ship-fit')).toEqual([0, 1]);
    expect(needs('ship-misfit')).toEqual([7]);
  });

  test('fit is the value-weighted share answered, and defects are what the answering features lack', () => {
    const f = (need: number, fit: number, quality: number): Feature => ({ id: need, need, fit, quality, upkeep: 0 });
    expect(fitOf(small, [f(0, 1, 1), f(1, 1, 1)])).toBeCloseTo(2 / 2.5, 9);
    expect(fitOf(small, [f(0, 1, 1), f(1, 1, 1), f(2, 1, 1)])).toBe(1);
    expect(fitOf(small, [f(0, 0.5, 1), f(1, 0.5, 1), f(1, 1, 1)])).toBeCloseTo((0.5 + 1) / 2.5, 9);
    expect(fitOf(small, [f(0, 1, 1)])).toBe(0);
    expect(defectsOf(small, [f(0, 1, 0.5), f(1, 1, 1), f(5, 1, 0)])).toBeCloseTo(0.25, 9);
    expect(defectsOf(small, [f(5, 1, 0)])).toBe(0);
  });

  test('a row that cannot be played says why', () => {
    const bad = (row: Partial<SegmentRow>) => () => checkSegment({ ...small, ...row });
    expect(bad({})).not.toThrow();
    expect(bad({ size: 2.5 })).toThrow('segment small: size');
    expect(bad({ size: -1 })).toThrow('size');
    expect(bad({ price: 0 })).toThrow('price');
    expect(bad({ patience: 1.5 })).toThrow('patience');
    expect(bad({ needs: [{ need: NEEDS, value: 1, minimum: true }] })).toThrow('need 8');
    expect(bad({ needs: [{ need: 0, value: 0, minimum: true }] })).toThrow('worth');
    expect(bad({ needs: [{ need: 0, value: 1, minimum: true }, { need: 0, value: 1, minimum: false }] })).toThrow('twice');
    expect(bad({ needs: [{ need: 0, value: 1, minimum: false }] })).toThrow('minimum need');
    expect(() => marketOf([{ ...small, size: 0.5 }])).toThrow('segment small');
  });
});

describe('play', () => {
  test('a fitting product earns and a misfit does not, and both replay', () => {
    const run = (name: string) =>
      play(RULES, { layout: LAYOUTS.find(l => l.name === name)!, bot: BOTS.find(b => b.name === 'idle')!, days: 120, seed: 1, deck: false });
    const fit = run('ship-fit');
    const value = (key: string) => Number(fit.lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
    expect(value('subscribers')).toBeGreaterThan(0);
    expect(value('revenue')).toBeGreaterThan(0);
    expect(fit.replayMatches).toBe(true);
    expect(run('ship-misfit').lines).toContain('subscribers: 0');
  });
});
