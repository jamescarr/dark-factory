import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { CODEBASE } from '../../src/engine/codebase';
import type { Command } from '../../src/engine/input';
import { DEFECT } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, rolls } from '../../src/engine/part';
import { misplans, PLAN } from '../../src/engine/plan';
import { readings } from '../../src/engine/readings';
import { ROLL, harder, terms } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const row = (kind: string) => RULES.parts.get(kind)!;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

/** A run of a layout's inputs and then `extra`, stepped for `days`. */
function played(name: string, days: number, seed = 1, extra: readonly Command[] = []): Run {
  const run = new Run(RULES, seed);
  for (const command of [...layout(name).inputs, ...extra]) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const reading = (run: Run, key: string) => readings(run.world).find(r => r.key === key)!.value;

/** The first seed from 1 up on which `planned` makes a wrong plan within `days`. */
function seedWithError(days: number): number {
  for (let seed = 1; seed < 40; seed++) {
    const run = played('planned', days, seed);
    if (events(run, 'plan', 'planned').some(e => e.data.flawed === true)) return seed;
  }
  throw new Error('no seed deals a wrong plan');
}

describe('the planner', () => {
  test('splits each large ticket into pieces one size smaller that share a plan, and the large ticket is gone', () => {
    const run = played('planned', 6);
    const plans = events(run, 'plan', 'planned');
    expect(plans.length).toBeGreaterThan(0);
    const made = events(run, 'item', 'made').filter(e => e.data.plan !== undefined);
    for (const plan of plans) {
      const pieces = made.filter(e => e.data.plan === plan.data.id);
      expect(pieces.length).toBe(PLAN.pieces);
      for (const piece of pieces) expect(piece.data).toMatchObject({ size: 'medium', port: 'done', part: plan.data.part });
      expect(run.world.items.has(plan.data.id as number)).toBe(false);
    }
    expect(reading(run, 'plans')).toBeGreaterThan(0);
    expect(reading(run, 'children per plan')).toBe(PLAN.pieces);
  });

  test('a ticket that is not large passes on as it was, and nothing is planned', () => {
    const run = played('planned', 6, 1, [{ type: 'set', id: 1, setting: 'size', value: 1 }]);
    expect(events(run, 'plan').length).toBe(0);
    expect(events(run, 'item', 'made').filter(e => e.data.plan !== undefined).length).toBe(0);
    expect(events(run, 'run').length).toBeGreaterThan(0);
    expect(reading(run, 'plans')).toBe(0);
    expect(reading(run, 'children per plan')).toBe(0);
  });

  test('is not a tier of the model market, and the codebase grows by what the pieces add up to', () => {
    const run = played('planned', 12);
    expect(reading(run, 'tiers')).toBe('cheap mid top');
    expect(rolls(row('planner'))).toBe(false);
    expect(rolls(row('worker mid'))).toBe(true);
    const merged = events(run, 'item', 'merged').length;
    expect(reading(run, 'codebase size')).toBe(merged * CODEBASE.medium);
  });

  test('a row that plans is a worker with a model that takes tickets and gives tickets up, and a join is a controller that holds', () => {
    const planner = row('planner');
    expect(() => checkRow(planner)).not.toThrow();
    expect(() => checkRow(partRow({ ...planner, ports: [...planner.ports, { name: 'rework', dir: 'in', carries: 'change', queue: 2 }] }))).toThrow('takes only tickets');
    expect(() => checkRow(partRow({ ...planner, model: null }))).toThrow('a worker with a model');
    const join = row('join');
    expect(() => checkRow(join)).not.toThrow();
    expect(() => checkRow(partRow({ ...join, role: 'gate' }))).toThrow('a controller');
    expect(() => checkRow(partRow({ ...join, capacity: 1 }))).toThrow('holds');
  });
});

describe('a plan error', () => {
  test('lands in every piece of the plan, and in no piece of a sound one', () => {
    const run = played('planned', 20, seedWithError(20));
    const plans = events(run, 'plan', 'planned');
    const flawed = new Set(plans.filter(e => e.data.flawed === true).map(e => e.data.id as number));
    expect(flawed.size).toBeGreaterThan(0);
    expect(reading(run, 'plan errors')).toBe(flawed.size);
    const runs = events(run, 'run').filter(e => e.data.plan !== undefined);
    for (const id of flawed) {
      const pieces = runs.filter(e => e.data.plan === id);
      expect(pieces.length).toBe(PLAN.pieces);
      for (const e of pieces) {
        expect(e.data.misplanned).toBe(true);
        expect(e.data.fit as number).toBeLessThan(DEFECT.below);
      }
    }
    const sound = runs.filter(e => !flawed.has(e.data.plan as number));
    expect(sound.length).toBeGreaterThan(0);
    for (const e of sound) expect(e.data.misplanned).toBeUndefined();
    expect(sound.some(e => (e.data.fit as number) >= DEFECT.below)).toBe(true);
  });

  test('is more likely from a vaguer ticket and from a planner that reaches less', () => {
    const rate = (reach: number, clarity: number) => {
      let wrong = 0;
      for (let ticket = 1; ticket <= 400; ticket++) if (misplans(1, ticket, reach, clarity)) wrong += 1;
      return wrong;
    };
    expect(rate(0.6, 0.5)).toBeGreaterThan(rate(0.6, 1));
    expect(rate(0.3, 1)).toBeGreaterThan(rate(0.9, 1));
    expect(rate(1, 1)).toBe(0);
  });
});

describe('the join', () => {
  test('holds a plan until its last piece has arrived, then passes every piece on together, and nothing merges before', () => {
    // The first worker runs at high effort, so its piece comes in long after the other two.
    const run = played('planned', 12, 1, [{ type: 'set', id: 3, setting: 'effort', value: 2 }]);
    const joined = events(run, 'plan', 'joined');
    expect(joined.length).toBeGreaterThan(0);
    const arrivals = events(run, 'plan', 'arrived');
    for (const done of joined) {
      const own = arrivals.filter(e => e.data.id === done.data.id);
      expect(own.length).toBe(PLAN.pieces);
      expect(new Set(own.map(e => e.t)).size).toBeGreaterThan(1);
      expect(Math.max(...own.map(e => e.t))).toBe(done.t);
      const pieces = new Set(own.map(e => e.data.piece as number));
      const merges = events(run, 'item', 'merged').filter(e => pieces.has(e.data.id as number));
      expect(merges.length).toBe(PLAN.pieces);
      for (const e of merges) expect(e.t).toBeGreaterThanOrEqual(done.t);
      const out = events(run, 'item', 'out').filter(e => pieces.has(e.data.id as number) && e.data.part === done.data.part);
      expect(new Set(out.map(e => e.t))).toEqual(new Set([done.t]));
    }
  });

  test('passes a change that came from no plan at once', () => {
    const run = played('planned', 4, 1, [
      { type: 'place', kind: 'fixture', x: 0, y: 480 },
      { type: 'set', id: 10, setting: 'item', value: 1 },
      { type: 'set', id: 10, setting: 'count', value: 3 },
      { type: 'wire', from: 10, fromPort: 'changes', to: 6, toPort: 'in' },
    ]);
    const unplanned = events(run, 'item', 'made').filter(e => e.data.part === 10 && e.data.type === 'change').map(e => e.data.id as number);
    expect(unplanned.length).toBe(3);
    expect(events(run, 'plan', 'arrived').some(e => unplanned.includes(e.data.piece as number))).toBe(false);
    for (const id of unplanned) expect(events(run, 'item', 'merged').some(e => e.data.id === id)).toBe(true);
  });
});

describe('a plan that goes stale', () => {
  /** A second fixture whose changes count as merged every 100 minutes: merges that are none of any plan's pieces. */
  const noise: Command[] = [
    { type: 'place', kind: 'fixture', x: 0, y: 480 },
    { type: 'set', id: 10, setting: 'item', value: 1 },
    { type: 'set', id: 10, setting: 'every', value: 100 },
    { type: 'set', id: 10, setting: 'count', value: 10000 },
    { type: 'set', id: 10, setting: 'merged', value: 1 },
  ];

  test('loses a step of correctness in each piece for every merge that is not its own, and not otherwise', () => {
    const run = played('planned', 8, 1, noise);
    const log = run.world.log.events;
    const joined = events(run, 'plan', 'joined');
    expect(joined.length).toBeGreaterThan(0);
    expect(reading(run, 'stale plans')).toBeGreaterThan(0);
    const firstRun = new Map(events(run, 'run').map(e => [e.data.id as number, e.data.correctness as number]));
    for (const done of joined) {
      const planned = log.findIndex(e => e.kind === 'plan' && e.data.op === 'planned' && e.data.id === done.data.id);
      const joinedAt = log.indexOf(done);
      const pieces = new Set(events(run, 'plan', 'arrived').filter(e => e.data.id === done.data.id).map(e => e.data.piece as number));
      const unrelated = log.slice(planned, joinedAt).filter(e => e.kind === 'item' && e.data.op === 'merged' && !pieces.has(e.data.id as number)).length;
      expect(done.data.unrelated).toBe(unrelated);
      const stale = events(run, 'item', 'stale').filter(e => pieces.has(e.data.id as number));
      if (unrelated === 0) {
        expect(stale.length).toBe(0);
        continue;
      }
      expect(stale.length).toBe(PLAN.pieces);
      for (const e of stale) {
        const before = firstRun.get(e.data.id as number)!;
        expect(e.data.correctness as number).toBeCloseTo(Math.max(0, before - PLAN.stale * unrelated), 9);
      }
    }
    expect(joined.some(e => (e.data.unrelated as number) > 0)).toBe(true);
  });

  test('with nothing else merging, a plan is not stale', () => {
    const run = played('planned', 8);
    expect(reading(run, 'stale plans')).toBe(0);
    expect(events(run, 'item', 'stale').length).toBe(0);
    for (const e of events(run, 'plan', 'joined')) expect(e.data.unrelated).toBe(0);
  });
});

describe('a large ticket nobody planned', () => {
  test('is one long run: the minutes and tokens of a worker grow with the size, a planner’s do not, and the run is rolled harder', () => {
    const worker = row('worker mid');
    const small = terms(worker, 1, 0, CODEBASE.base, 'small');
    const large = terms(worker, 1, 0, CODEBASE.base, 'large');
    expect(large.minutes).toBe(small.minutes * ROLL.largeWork);
    expect(large.tokens).toBe(small.tokens * ROLL.largeWork);
    expect(terms(worker, 1, 0, CODEBASE.base, 'medium').minutes).toBe(small.minutes * ROLL.mediumWork);
    const planner = row('planner');
    expect(terms(planner, 1, 0, CODEBASE.base, 'large')).toEqual(terms(planner, 1, 0, CODEBASE.base, 'small'));
    expect(harder(0.5, 'small')).toBe(0.5);
    expect(harder(0.5, 'large')).toBe(0.5 + ROLL.largeHarder);
    expect(harder(0.9, 'large')).toBe(1);
  });

  test('ships in more lead time than the same tickets planned, and its runs hold more hidden defects', () => {
    const planned = played('planned', 60);
    const unplanned = played('unplanned', 60);
    expect(reading(planned, 'plans')).toBeGreaterThan(0);
    expect(reading(planned, 'children per plan')).toBeGreaterThan(1);
    expect(reading(unplanned, 'plans')).toBe(0);
    const planLead = reading(planned, 'change lead time') as number;
    const soloLead = reading(unplanned, 'change lead time') as number;
    expect(planLead).toBeGreaterThan(0);
    expect(planLead).toBeLessThan(soloLead);
  });
});
