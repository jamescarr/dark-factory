import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { QUALITY } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, stepUp } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { partReadings } from '../../src/engine/readings';
import { ROLL, roll } from '../../src/engine/roll';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { DISPATCH, TEMPLATE } from '../../src/engine/trigger';

const DAY = 1440;
const loopInputs = LAYOUTS.find(l => l.name === 'loop')!.inputs;
const PROMPTED = 1;

function started(commands: readonly Command[], seed = 1): Run {
  const run = openRun(new Run(RULES, seed));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

function runFor(run: Run, minutes: number): Run {
  const end = run.world.t + minutes;
  while (run.world.t < end) run.step();
  return run;
}

const runEvents = (run: Run) => run.world.log.events.filter(e => e.kind === 'run');
const template = (run: Run) => partReadings(run.world, 2).find(r => r.key === TEMPLATE.name)!.value;

function summary(layout: string, seed: number, days: number): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: LAYOUTS.find(l => l.name === layout)!, bot: BOTS.find(b => b.name === 'idle')!, days, seed });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

describe('the loop layout', () => {
  test('ships tickets with no acts, reworks failures, and replays', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = summary('loop', seed, 5);
      expect(Number(s.merged)).toBeGreaterThan(0);
      expect(s.acts).toBe('0');
      expect(Number(s.reworks)).toBeGreaterThan(0);
      expect(Number(s.caught)).toBeGreaterThan(0);
    }
  });

  test('keeps shipping for a month: nothing stalls the loop', () => {
    const early = Number(summary('loop', 1, 10).merged);
    const late = Number(summary('loop', 1, 30).merged);
    expect(late).toBeGreaterThan(2 * early);
  });

  test('every run in it is at the template clarity, below what a hand prompt gives, and the same dice at full clarity do better', () => {
    const run = runFor(started(loopInputs), 5 * DAY);
    const events = runEvents(run);
    expect(events.length).toBeGreaterThan(20);
    const model = RULES.parts.get('worker mid')!.model!;
    let wired = 0;
    let prompted = 0;
    for (const { data } of events) {
      expect(data.clarity).toBe(TEMPLATE.value);
      expect(data.clarity as number).toBeLessThan(PROMPTED);
      // A run that removed its failing checks rolled nothing: it left the change as it was.
      if (data.removed) continue;
      const report = { attempt: (data.attempt as number) - 1, precision: data.precision as number, fields: (data.named as string).split(' ').filter(Boolean) as (typeof QUALITY)[number][] };
      const same = { item: data.id as number, attempt: data.attempt as number, difficulty: data.difficulty as number, effort: data.effort as number, report };
      const hand = roll(1, model, { ...same, clarity: PROMPTED });
      for (const field of QUALITY) {
        expect(hand[field]).toBeGreaterThanOrEqual(data[field] as number);
        wired += data[field] as number;
        prompted += hand[field];
      }
    }
    expect(prompted).toBeGreaterThan(wired);
  });
});

describe('rework', () => {
  const model = RULES.parts.get('worker mid')!.model!;
  const base = { item: 7, attempt: 2, difficulty: 0.9, effort: 1, clarity: 1 };
  const report = (precision: number, fields: readonly (typeof QUALITY)[number][], attempt = 1) => ({ attempt, precision, fields });

  test('a precise report lifts the fields it names, a vague one lifts them less, and nothing else moves', () => {
    const none = roll(1, model, base);
    const precise = roll(1, model, { ...base, report: report(0.9, ['correctness']) });
    const vague = roll(1, model, { ...base, report: report(0.3, ['correctness']) });
    expect(precise.correctness).toBeGreaterThan(vague.correctness);
    expect(vague.correctness).toBeGreaterThan(none.correctness);
    for (const field of ['fit', 'operability', 'maintainability'] as const) {
      expect(precise[field]).toBe(none[field]);
      expect(vague[field]).toBe(none[field]);
    }
    expect(precise.correctness - none.correctness).toBeCloseTo(ROLL.reportLift * 0.9, 9);
  });

  test('a report that names nothing, or is about another attempt, lifts nothing', () => {
    const none = roll(1, model, base);
    expect(roll(1, model, { ...base, report: report(0.9, []) })).toEqual(none);
    expect(roll(1, model, { ...base, report: report(0.9, ['fit'], 3) })).toEqual(none);
    expect(roll(1, model, { ...base, report: null })).toEqual(none);
  });

  test('the report on a rework run is the one its gate wrote: its precision shows in the run event', () => {
    for (const [gate, precision] of [['unit tests', 0.9], ['review', 0.3]] as const) {
      const swapped = loopInputs.map(c => (c.type === 'place' && c.kind === 'unit tests' ? { ...c, kind: gate } : c));
      const events = runEvents(runFor(started(swapped), 5 * DAY));
      const reworked = events.filter(e => (e.data.attempt as number) > 1 && e.data.named !== '');
      expect(reworked.length).toBeGreaterThan(0);
      expect(reworked.every(e => e.data.precision === precision)).toBe(true);
      expect(events.filter(e => e.data.attempt === 1).every(e => e.data.precision === 0 && e.data.named === '')).toBe(true);
    }
  });
});

describe('dispatch', () => {
  const dispatchOff: Command = { type: 'set', id: 2, setting: DISPATCH.name, value: 0 };

  test('with dispatch off no ticket is pulled: it waits in the queue and holds the source upstream', () => {
    const run = runFor(started([...loopInputs, dispatchOff]), 3 * DAY);
    expect(runEvents(run)).toHaveLength(0);
    const worker = run.world.stations.get(2)!;
    expect(worker.queues.get('tickets')!.items).toHaveLength(4);
    expect(worker.work).toHaveLength(0);
    expect(run.world.stations.get(1)!.outlets.get('tickets')!.items.length).toBeGreaterThan(0);
  });

  test('with dispatch on the same wiring pulls tickets', () => {
    expect(runEvents(runFor(started(loopInputs), 3 * DAY)).length).toBeGreaterThan(0);
  });

  test('a rework still runs with dispatch off, and goes ahead of a waiting ticket', () => {
    const run = runFor(
      started([
        { type: 'place', kind: 'fixture', x: 0, y: 0 },
        { type: 'place', kind: 'fixture', x: 0, y: 100 },
        { type: 'place', kind: 'worker mid', x: 200, y: 0 },
        { type: 'set', id: 1, setting: 'count', value: 1 },
        { type: 'set', id: 2, setting: 'item', value: 1 },
        { type: 'set', id: 2, setting: 'count', value: 3 },
        { type: 'set', id: 3, setting: DISPATCH.name, value: 0 },
        { type: 'wire', from: 1, fromPort: 'tickets', to: 3, toPort: 'tickets' },
        { type: 'wire', from: 2, fromPort: 'changes', to: 3, toPort: 'rework' },
      ]),
      DAY,
    );
    const events = runEvents(run);
    expect(events).toHaveLength(3);
    expect(events.every(e => e.data.attempt === 2)).toBe(true);
    expect(run.world.stations.get(3)!.queues.get('tickets')!.items).toHaveLength(1);
  });
});

describe('improve template', () => {
  const improve = (part = 2): Command => ({ type: 'act', act: 'improve template', args: { part } });

  test('takes the hand two hours, then raises the template one step', () => {
    const run = started([...loopInputs, improve()]);
    runFor(run, 119);
    expect(template(run)).toBe(0.8);
    runFor(run, 1);
    expect(template(run)).toBe(0.85);
    expect(run.world.hand.done).toBe(1);
  });

  test('every run a part starts afterwards uses the better template, and the template stops at its top', () => {
    const run = started([...loopInputs, improve(), improve(), improve()]);
    runFor(run, 3 * DAY);
    expect(template(run)).toBe(0.95);
    const clarities = runEvents(run).map(e => e.data.clarity as number);
    expect(clarities[0]).toBe(0.8);
    expect(clarities.at(-1)).toBe(0.95);
    expect([...clarities].sort((a, b) => a - b)).toEqual(clarities);
    expect(run.submit(improve())).toBe(false);
  });

  test('is refused for a part with no template, a part that is not there, and a template at its top', () => {
    const run = started(loopInputs);
    expect(run.submit(improve(1))).toBe(false);
    expect(run.submit(improve(99))).toBe(false);
    expect(run.submit({ type: 'act', act: 'improve template', args: {} })).toBe(false);
    expect(run.submit(improve(2))).toBe(true);
  });

  test('is the only way up: an edit cannot set the template', () => {
    const run = started(loopInputs);
    expect(run.submit({ type: 'set', id: 2, setting: TEMPLATE.name, value: 0.95 })).toBe(false);
    expect(template(run)).toBe(0.8);
    expect(run.submit({ type: 'set', id: 2, setting: DISPATCH.name, value: 0 })).toBe(true);
  });

  test('a save with the act replays to the same run', () => {
    const run = runFor(started([...loopInputs, improve()]), 2 * DAY);
    const saved = parseSave(JSON.stringify(run.save()));
    const again = saved ? restore(RULES, saved) : null;
    expect(again?.digest).toBe(run.digest);
    expect(again && template(again)).toBe(0.85);
  });
});

describe('rows with a template', () => {
  test('a template must stay below a hand prompt', () => {
    const base = { kind: 'x', role: 'worker' as const };
    expect(() => checkRow(partRow({ ...base, settings: [TEMPLATE] }))).not.toThrow();
    expect(() => checkRow(partRow({ ...base, settings: [{ ...TEMPLATE, max: 1 }] }))).toThrow('below a hand prompt');
  });

  test('the next step up the grid is exact and held at the top', () => {
    expect(stepUp(TEMPLATE, 0.8)).toBe(0.85);
    expect(stepUp(TEMPLATE, 0.85)).toBe(0.9);
    expect(stepUp(TEMPLATE, 0.9)).toBe(0.95);
    expect(stepUp(TEMPLATE, 0.95)).toBe(0.95);
  });
});
