import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK, dayOf } from '../../src/engine/clock';
import { parseCommand, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { SEGMENTS } from '../../src/engine/segments';
import { SYSTEMS } from '../../src/engine/systems';
import { MARKET, marketOf } from '../../src/engine/systems/market';
import { REPUTATION } from '../../src/engine/systems/reputation';
import { PARTS } from '../../src/engine/parts';

const DAY = CLOCK.minutesPerDay;
// Enough users that a latent defect fires on the first day it is dealt.
const CROWD = 1e9;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const layoutRun = (name: string, rules = RULES): Run => {
  const run = openRun(new Run(rules, 1));
  send(run, { type: 'deck', dealt: false }, ...LAYOUTS.find(l => l.name === name)!.inputs);
  return run;
};

/** Subscribers after each day's tick, for `days` days. */
function subscribersByDay(run: Run, days: number): number[] {
  const out: number[] = [];
  for (let d = 0; d < days; d++) {
    runTo(run, (d + 1) * DAY);
    out.push(read(run).subscribers as number);
  }
  return out;
}

/** Production is down for `days` whole days from day `from`, on an empty factory. */
function outageRun(from: number, days: number): Run {
  const run = openRun(new Run(RULES, 1));
  send(run, { type: 'deck', dealt: false }, { type: 'outage', from: from * DAY, minutes: days * DAY });
  return run;
}

describe('reputation', () => {
  test('a day of outage costs the fall, a day up earns the rise, and it stays within 0 and 1', () => {
    const run = outageRun(1, 1);
    runTo(run, DAY);
    expect(read(run).reputation).toBe(1);
    expect(events(run, 'reputation')).toHaveLength(0);
    runTo(run, 2 * DAY);
    expect(events(run, 'reputation').map(e => [dayOf(e.t), e.data.value, e.data.outage])).toEqual([[1, 1 - REPUTATION.fallPerDay, DAY]]);
    runTo(run, 4 * DAY);
    expect(read(run).reputation).toBe(Math.round((1 - REPUTATION.fallPerDay + 2 * REPUTATION.risePerDay) * 100) / 100);

    const long = outageRun(0, 30);
    runTo(long, 40 * DAY);
    const values = events(long, 'reputation').map(e => e.data.value as number);
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(values.every(v => v >= 0 && v <= 1)).toBe(true);
  });

  test('part of a day down costs in proportion, and falling is faster than building', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, { type: 'outage', from: 0, minutes: DAY / 2 });
    runTo(run, DAY);
    const half = events(run, 'reputation')[0]!.data.value as number;
    expect(half).toBeCloseTo(1 - (REPUTATION.fallPerDay * 0.5) + REPUTATION.risePerDay * 0.5, 9);
    expect(REPUTATION.fallPerDay).toBeGreaterThan(REPUTATION.risePerDay * 10);
  });

  test('an outage minute counts once, and the total is a reading', () => {
    const run = outageRun(2, 3);
    runTo(run, 10 * DAY);
    expect(read(run)['outage minutes']).toBe(3 * DAY);
  });

  test('an incident takes production down from the minute it opens until it is mitigated, and no longer', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id: 1, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
      { type: 'traffic', users: CROWD },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      { type: 'set', id: 3, setting: 'item', value: 1 },
      { type: 'set', id: 3, setting: 'count', value: 1 },
      { type: 'set', id: 3, setting: 'every', value: 10 },
      { type: 'set', id: 3, setting: 'merged', value: 1 },
      { type: 'set', id: 3, setting: 'correctness', value: 0 },
      { type: 'wire', from: 3, fromPort: 'changes', to: 1, toPort: 'in' },
      { type: 'place', kind: 'monitoring', x: 0, y: 900 },
    );
    runTo(run, 5 * DAY);
    expect(run.world.production.incidents.get(1)!.stage).toBe(1);
    const opened = events(run, 'incident', 'opened')[0]!.t;
    // Down from the minute it opened, through detect and into diagnose.
    expect(read(run)['outage minutes']).toBe(5 * DAY - opened);
    send(run, { type: 'act', act: 'respond', args: { incident: 1 } }, { type: 'act', act: 'respond', args: { incident: 1 } });
    runTo(run, 8 * DAY);
    const mitigated = events(run, 'incident', 'stage').find(e => e.data.stage === 'mitigate')!.t;
    expect(read(run)['outage minutes']).toBe(mitigated - opened);
    // Fix and learn are still open, and the users are back.
    expect(run.world.production.incidents.size).toBe(1);
    runTo(run, 12 * DAY);
    expect(read(run)['outage minutes']).toBe(mitigated - opened);
  });

  test('an incident nobody responds to keeps production down', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id: 1, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
      { type: 'traffic', users: CROWD },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      { type: 'set', id: 3, setting: 'item', value: 1 },
      { type: 'set', id: 3, setting: 'count', value: 1 },
      { type: 'set', id: 3, setting: 'every', value: 10 },
      { type: 'set', id: 3, setting: 'merged', value: 1 },
      { type: 'set', id: 3, setting: 'correctness', value: 0 },
      { type: 'wire', from: 3, fromPort: 'changes', to: 1, toPort: 'in' },
    );
    runTo(run, 10 * DAY);
    const before = read(run)['outage minutes'] as number;
    runTo(run, 20 * DAY);
    expect((read(run)['outage minutes'] as number) - before).toBe(10 * DAY);
    expect(read(run).reputation).toBeLessThan(1);
  });
});

describe('the outage input', () => {
  test('is a whole minute and a whole length of at least 1, still to come, and the same window twice is refused', () => {
    const run = new Run(RULES, 1);
    for (const [from, minutes] of [[-1, 5], [1.5, 5], [10, 0], [10, 2.5], [10, -3]] as const) {
      expect(run.submit({ type: 'outage', from, minutes })).toBe(false);
    }
    expect(run.submit({ type: 'outage', from: 10, minutes: 5 })).toBe(true);
    expect(run.submit({ type: 'outage', from: 10, minutes: 5 })).toBe(false);
    expect(run.submit({ type: 'outage', from: 10, minutes: 6 })).toBe(true);
    runTo(run, 100);
    // A window that is already over is refused.
    expect(run.submit({ type: 'outage', from: 10, minutes: 6 })).toBe(false);
    expect(run.inputs).toHaveLength(2);
  });

  test('parses from storage, drops what is not a command, and replays from its saved text', () => {
    expect(parseCommand({ type: 'outage', from: 3, minutes: 9, extra: 1 })).toEqual({ type: 'outage', from: 3, minutes: 9 });
    for (const bad of [{ from: -1, minutes: 9 }, { from: 3, minutes: '9' }, { from: 3 }, { from: 3.5, minutes: 9 }]) {
      expect(parseCommand({ type: 'outage', ...bad })).toBeNull();
    }
    const run = layoutRun('live-outage');
    runTo(run, 70 * DAY);
    const saved = parseSave(JSON.stringify(run.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(run.digest);
  });
});

describe('churn follows reputation after a lag', () => {
  const OUT_FROM = 45;
  const OUT_DAYS = 10;
  const lag = MARKET.reputationLagDays;
  const calm = subscribersByDay(layoutRun('ship-fit'), 360);
  const hit = (() => {
    const run = layoutRun('live-outage');
    return { run, subscribers: subscribersByDay(run, 360) };
  })();

  test('the layout is the ship-fit factory with an outage, and nothing else differs before it', () => {
    const a = LAYOUTS.find(l => l.name === 'live-outage')!.inputs;
    const b = LAYOUTS.find(l => l.name === 'ship-fit')!.inputs;
    expect(a.slice(0, b.length)).toEqual([...b]);
    expect(a.slice(b.length)).toEqual([{ type: 'outage', from: OUT_FROM * DAY, minutes: OUT_DAYS * DAY }]);
  });

  test('a long outage costs nothing on the day and nothing for weeks, then subscribers leave', () => {
    // Reputation falls through the outage itself.
    const run = layoutRun('live-outage');
    runTo(run, (OUT_FROM + OUT_DAYS) * DAY);
    expect(read(run).reputation as number).toBeCloseTo(0, 9);
    // Yet the subscribers are exactly as they were until the market hears of it.
    expect(hit.subscribers.slice(0, OUT_FROM + lag)).toEqual(calm.slice(0, OUT_FROM + lag));
    // Weeks later they are fewer, and still fewer long after.
    for (const day of [OUT_FROM + lag + 25, OUT_FROM + lag + 60, 180]) expect(hit.subscribers[day]!).toBeLessThan(calm[day]!);
  });

  test('how long the market takes to feel it is the tuning’s lag', () => {
    const rules = makeRules({
      parts: PARTS,
      systems: SYSTEMS.map(s => (s.name === 'market' ? marketOf(SEGMENTS, { ...MARKET, reputationLagDays: 5 }) : s)),
      acts: [...RULES.acts.values()],
    });
    const quick = subscribersByDay(layoutRun('live-outage', rules), 80);
    const same = subscribersByDay(layoutRun('ship-fit', rules), 80);
    expect(quick.slice(0, OUT_FROM + 5)).toEqual(same.slice(0, OUT_FROM + 5));
    expect(quick[OUT_FROM + 20]!).toBeLessThan(same[OUT_FROM + 20]!);
    // With the shipped lag it has not bitten yet.
    expect(hit.subscribers[OUT_FROM + 20]!).toBe(calm[OUT_FROM + 20]!);
  });

  test('subscribers take longer to come back than they took to fall, and so does reputation', () => {
    const { subscribers } = hit;
    let peak = 0;
    for (let d = 0; d < OUT_FROM + lag + 15; d++) if (subscribers[d]! >= subscribers[peak]!) peak = d;
    let trough = peak;
    for (let d = peak; d < 200; d++) if (subscribers[d]! < subscribers[trough]!) trough = d;
    const back = subscribers.findIndex((n, d) => d > trough && n >= subscribers[peak]!);
    expect(trough).toBeGreaterThan(peak);
    expect(back).toBeGreaterThan(trough);
    expect(back - trough).toBeGreaterThan(trough - peak);

    const values = events(hit.run, 'reputation');
    const first = values.findIndex(e => (e.data.value as number) < 1);
    const floor = Math.min(...values.map(e => e.data.value as number));
    const lowest = values.findIndex(e => e.data.value === floor);
    expect(floor).toBeLessThan(0.001);
    const full = values.findIndex(e => e.data.value === 1);
    expect(first).toBeGreaterThanOrEqual(0);
    expect(full).toBeGreaterThan(lowest);
    const fell = dayOf(values[lowest]!.t) - dayOf(values[first]!.t);
    expect(dayOf(values[full]!.t) - dayOf(values[lowest]!.t)).toBeGreaterThan(fell);
  });

  test('a run that never goes down never feels reputation: nothing is announced and churn is as before', () => {
    const run = layoutRun('ship-fit');
    runTo(run, 120 * DAY);
    expect(events(run, 'reputation')).toHaveLength(0);
    expect(read(run).reputation).toBe(1);
    expect(read(run)['outage minutes']).toBe(0);
  });
});

describe('play', () => {
  const lines = (name: string, days: number) =>
    play(RULES, { layout: LAYOUTS.find(l => l.name === name)!, bot: BOTS.find(b => b.name === 'idle')!, days, seed: 1, deck: false });
  const byMonth = (out: string[]) =>
    out
      .find(l => l.startsWith('subscribers by month: '))!
      .slice('subscribers by month: '.length)
      .split(', ')
      .map(Number);

  test('live-outage prints subscribers falling in the month after the outage and not back two months later, and replays', () => {
    const { lines: out, replayMatches } = lines('live-outage', 120);
    const months = byMonth(out);
    expect(months).toHaveLength(4);
    // The outage is in month 2 (index 1); the fall shows in month 3 and the recovery has not happened by month 4.
    expect(months[1]!).toBeGreaterThan(months[0]!);
    expect(months[2]!).toBeLessThan(months[1]!);
    expect(months[3]!).toBeLessThan(months[1]!);
    expect(out).toContain('reputation: 0.33');
    expect(replayMatches).toBe(true);
  });

  test('the same factory with no outage keeps growing every month', () => {
    const months = byMonth(lines('ship-fit', 120).lines);
    expect(months).toEqual([...months].sort((a, b) => a - b));
    expect(months[3]!).toBeGreaterThan(byMonth(lines('live-outage', 120).lines)[3]!);
  });

  test('a run with no product has no months to show', () => {
    expect(lines('empty', 10).lines).toContain('subscribers by month: none');
  });
});
