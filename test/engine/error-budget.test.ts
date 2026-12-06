import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { OBJECTIVE, OBJECTIVES, allowance, left, spendOf } from '../../src/engine/error-budget';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { Run } from '../../src/engine/run';
import { TRIGGER } from '../../src/engine/signal';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const idle = BOTS.find(b => b.name === 'idle')!;

function summary(inputs: readonly Command[], days: number): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: { name: 'x', inputs }, bot: idle, days, seed: 1 });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

function started(commands: readonly Command[]): Run {
  const run = openRun(new Run(RULES, 1));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

const hold = (run: Run) => run.world.stations.get(5)!.signals.get('hold') ?? 0;
const live = (run: Run) => run.world.log.events.filter(e => e.kind === 'deploy' && e.data.op === 'live').map(e => e.t);

describe('the error budget row', () => {
  const spec = { kind: 'x', role: 'controller', budgets: true, ports: [{ name: 'spent', dir: 'out', carries: 'signal' }], settings: [OBJECTIVE] } as const;
  const ok = (row: Parameters<typeof partRow>[0]) => () => checkRow(partRow(row));

  test('keeps one signal output, no input and an objective setting', () => {
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, ports: [] })).toThrow('one signal output and no input');
    expect(ok({ ...spec, ports: [...spec.ports, { name: 'in', dir: 'in', carries: 'signal', queue: 1 }] })).toThrow('one signal output and no input');
    expect(ok({ ...spec, settings: [] })).toThrow('has an objective setting');
    expect(ok({ ...spec, settings: [{ ...OBJECTIVE, max: 5 }] })).toThrow('has an objective setting');
  });

  test('is a controller with a rent, on the shelf after a hundred subscribers, with three objectives', () => {
    const row = RULES.parts.get('error budget')!;
    expect(row.role).toBe('controller');
    expect(row.rent).toBeGreaterThan(0);
    expect(row.unlock).toBe('hundred subscribers');
    expect(row.settings.find(s => s.name === 'objective')!.options).toEqual(['99%', '99.5%', '99.9%']);
  });

  test('allows 432, 216 and 43.2 outage minutes in 30 days', () => {
    expect(OBJECTIVES.map((_, i) => allowance(i))).toEqual([432, 216, 43.2]);
  });
});

describe('the rollback row', () => {
  const spec = { kind: 'x', role: 'controller', rollsBack: true, ports: [TRIGGER], cuts: { mitigate: 0.25 } } as const;
  const ok = (row: Parameters<typeof partRow>[0]) => () => checkRow(partRow(row));

  test('a part that rolls back has a trigger input and cuts mitigate, and only it has a trigger', () => {
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, ports: [] })).toThrow('has a trigger input');
    expect(ok({ ...spec, cuts: {} })).toThrow('cuts mitigate');
    expect(ok({ ...spec, rollsBack: false })).toThrow('only a part that rolls back has a trigger input');
    expect(RULES.parts.get('rollback')!.ports.map(p => p.name)).toEqual(['trigger']);
  });
});

describe('the budget-freeze layout', () => {
  test('stops deploying while the budget is gone, and deploys again once the window has room', () => {
    const run = started(layout('budget-freeze').inputs);
    let frozen: number | null = null;
    let freed: number | null = null;
    for (let t = 0; t < 90 * DAY; t++) {
      run.step();
      // The hold follows the budget: on exactly while the 30-day window has spent the allowance.
      expect(hold(run)).toBe(left(spendOf(run.world)!, 0) <= 0 ? 1 : 0);
      if (hold(run) === 1 && frozen === null) frozen = run.world.t;
      if (hold(run) === 0 && frozen !== null && freed === null) freed = run.world.t;
    }
    expect(frozen).not.toBeNull();
    expect(freed).not.toBeNull();
    expect(freed! - frozen!).toBeGreaterThan(DAY);
    const lives = live(run);
    expect(lives.some(t => t < frozen!)).toBe(true);
    expect(lives.filter(t => t >= frozen! + DAY && t < freed!)).toEqual([]);
    expect(lives.some(t => t >= freed!)).toBe(true);
    expect(Number(summary(layout('budget-freeze').inputs, 90)['minutes held'])).toBeGreaterThan(0);
  });

  test('a day of outage leaves the window after 30 days', () => {
    const run = started(layout('budget-freeze').inputs);
    while (!hold(run) && run.world.t < 90 * DAY) run.step();
    const spend = spendOf(run.world)!;
    expect(spend.prior + spend.today).toBeGreaterThanOrEqual(allowance(0));
    // No window ever holds more than 30 days of outage: the total is what the last 30 days summed to.
    for (let t = 0; t < 60 * DAY; t++) run.step();
    const days = spend.days.slice(Math.max(0, spend.day - 29), spend.day);
    expect(spend.prior).toBeCloseTo(days.reduce((a, b) => a + b, 0), 6);
  });

  test('an outage counts for exactly 30 days: on day 29 it still spends the budget and on day 30 it is gone', () => {
    const run = started([
      { type: 'place', kind: 'error budget', x: 0, y: 0 },
      { type: 'outage', from: 100, minutes: 500 },
    ]);
    const spentAt = (t: number) => {
      while (run.world.t < t) run.step();
      return left(spendOf(run.world)!, 0) <= 0;
    };
    expect(spentAt(700)).toBe(true);
    expect(spentAt(29 * DAY + 100)).toBe(true);
    expect(spentAt(30 * DAY + 100)).toBe(false);
  });

  test('a tighter objective freezes sooner', () => {
    const first = (objective: number) => {
      const run = started([...layout('budget-freeze').inputs, ...(objective === 0 ? [] : [{ type: 'set', id: 9, setting: 'objective', value: objective } as const])]);
      while (!hold(run) && run.world.t < 90 * DAY) run.step();
      return run.world.t;
    };
    expect(first(2)).toBeLessThan(first(0));
  });

  test('with the wire taken out the same factory deploys through the overspend', () => {
    const without = layout('budget-freeze').inputs.filter(c => !(c.type === 'wire' && c.from === 9));
    expect(summary(without, 90)['minutes held']).toBe('0');
  });
});

describe('the auto-rollback layout', () => {
  test('ends mitigate by signal with no acts, and restores faster than the same factory without the rollback', () => {
    const rolled = summary(layout('auto-rollback').inputs, 90);
    const without = summary(layout('live-responder').inputs, 90);
    expect(rolled['acts']).toBe('0');
    expect(Number(rolled['rollbacks by signal'])).toBeGreaterThan(0);
    expect(without['rollbacks by signal']).toBe('0');
    expect(Number(rolled['time to restore'])).toBeLessThan(Number(without['time to restore']));
  });

  test('every stage a rollback ends is a mitigate stage, by the part, and none waits for the responder', () => {
    const run = started(layout('auto-rollback').inputs);
    for (let t = 0; t < 90 * DAY; t++) run.step();
    const stages = run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'stage');
    const rolled = stages.filter(e => e.data.by === 'rollback');
    expect(rolled.length).toBeGreaterThan(0);
    for (const e of rolled) expect(e.data.stage).toBe('mitigate');
    const readings = Object.fromEntries(
      run.world.rules.systems.flatMap((system, i) => system.readings?.(run.world, run.world.state[i]) ?? []).map(r => [r.key, r.value]),
    );
    expect(readings['rollbacks by signal']).toBe(rolled.length);
  });

  test('with the trigger unwired the rollback ends no stage by signal and the responder works mitigate', () => {
    const unwired = layout('auto-rollback').inputs.filter(c => !(c.type === 'wire' && c.to === 9));
    const month = summary(unwired, 90);
    expect(month['rollbacks by signal']).toBe('0');
    expect(Number(month['stages by responder'])).toBeGreaterThan(Number(summary(layout('auto-rollback').inputs, 90)['stages by responder']));
  });
});
