import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { wideLoopOf } from '../../src/engine/layouts/wide-loop';
import { conflictReadings, contextReading, instrumentReadings, readings, waitingReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { describeWaiting } from '../../src/app/queue';
import { instruments, type Instrument } from '../../src/app/sensors';
import { contextPast, contextShare, isStock, stockGauges, STOCKS } from '../../src/app/stocks';
import { openRun } from '../open';

function play(inputs: readonly Command[]): Run {
  const run = new Run(RULES, 1);
  for (const command of inputs) expect(run.submit(command)).toBe(true);
  return run;
}

function layout(name: string): readonly Command[] {
  return LAYOUTS.find(l => l.name === name)!.inputs;
}

/** Runs until the start of day `day`. */
function until(run: Run, day: number): void {
  while (run.world.t < day * CLOCK.minutesPerDay) run.step();
}

const shown = (run: Run): Instrument[] => instruments(instrumentReadings(run.world), kind => RULES.parts.get(kind));
const codebase = (list: readonly Instrument[]) => list.flatMap(i => i.stocks).find(g => g.key === 'codebase size');

const WORKER = 2;

describe('the stocks are gauges in the Readings tab', () => {
  test('with metrics placed the codebase gauge is higher on day 180 than on day 30; without it no gauge shows', () => {
    const bare = play(layout('loop'));
    const sensed = play([...layout('loop'), { type: 'place', kind: 'metrics', x: 960, y: 0 }]);
    until(bare, 30);
    until(sensed, 30);
    const early = codebase(shown(sensed));
    expect(early).toBeDefined();
    until(bare, 180);
    until(sensed, 180);
    const late = codebase(shown(sensed));
    expect(late!.fill).toBeGreaterThan(early!.fill);
    expect(late!.shown).not.toBe(early!.shown);
    expect(shown(bare)).toEqual([]);
  });

  test('a stock is a gauge and not also a line of numbers, and the others stay lines', () => {
    const run = play([...layout('loop'), { type: 'place', kind: 'metrics', x: 960, y: 0 }]);
    until(run, 30);
    const [metrics] = shown(run);
    expect(metrics!.stocks.map(g => g.key)).toEqual(STOCKS.map(s => s.key).filter(key => metrics!.stocks.some(g => g.key === key)));
    for (const key of ['codebase size', 'debt']) expect(metrics!.stocks.map(g => g.key)).toContain(key);
    for (const reading of metrics!.readings) expect(isStock(reading.key)).toBe(false);
    expect(metrics!.readings.map(r => r.key)).toContain('merged');
  });

  test('a gauge never reads the truth: a sensor that reports another group shows none', () => {
    const run = play([...layout('loop'), { type: 'place', kind: 'monitoring', x: 960, y: 0 }]);
    until(run, 30);
    expect(shown(run).flatMap(i => i.stocks)).toEqual([]);
  });

  test('a gauge is clamped to its bar and knowledge freshness is a share', () => {
    const [codebase, debt, freshness] = stockGauges([
      { key: 'codebase size', value: 5000 },
      { key: 'debt', value: -3 },
      { key: 'knowledge freshness', value: 0.325, age: 90 },
    ]);
    expect(codebase!.fill).toBe(1);
    expect(debt!.fill).toBe(0);
    expect(freshness).toMatchObject({ fill: 0.325, shown: '33%', age: 90 });
    expect(stockGauges([{ key: 'merged', value: 4 }])).toEqual([]);
  });
});

describe('a worker tile shows how full its context is', () => {
  test('only while a sensor reports the codebase, and only for a part with a model', () => {
    const run = play([...layout('loop'), { type: 'place', kind: 'metrics', x: 960, y: 0 }]);
    const alone = play(layout('loop'));
    until(run, 30);
    until(alone, 30);
    expect(contextReading(alone.world, WORKER)).toBeNull();
    expect(contextReading(run.world, 1)).toBeNull();
    const early = contextReading(run.world, WORKER)!;
    expect(early.ceiling).toBe(RULES.parts.get('worker mid')!.model!.context);
    until(run, 180);
    expect(contextReading(run.world, WORKER)!.context).toBeGreaterThan(early.context);
  });

  test('the bar ends at one and a half ceilings, and past the ceiling is past', () => {
    expect(contextShare({ context: 100, ceiling: 200 })).toBeCloseTo(1 / 3);
    expect(contextShare({ context: 900, ceiling: 200 })).toBe(1);
    expect(contextPast({ context: 200, ceiling: 200 })).toBe(false);
    expect(contextPast({ context: 201, ceiling: 200 })).toBe(true);
  });
});

describe('a conflict is announced and listed', () => {
  const GATE = 10;
  /** Eight workers into one gate, and what the gate fails goes nowhere: it waits for the player. */
  const unwired = wideLoopOf(false).filter(c => !(c.type === 'wire' && c.from === GATE && c.fromPort === 'failed'));

  test('a conflict a gate caught is read once, from the part that caught it', () => {
    const run = play(wideLoopOf(false));
    until(run, 60);
    const caught = conflictReadings(run.world, 0);
    expect(caught.length).toBeGreaterThan(0);
    expect(caught.length).toBe(readings(run.world).find(r => r.key === 'conflicts')!.value as number);
    expect(new Set(caught.map(c => c.part))).toEqual(new Set([GATE]));
    expect(caught.map(c => c.t)).toEqual([...caught.map(c => c.t)].sort((a, b) => a - b));
    const last = caught[caught.length - 1]!.t;
    expect(conflictReadings(run.world, last + 1)).toEqual([]);
  });

  test('a change a gate caught as a conflict waits for the player in a row of its own', () => {
    const run = openRun(new Run(RULES, 1));
    for (const command of unwired) if (command.type !== 'open') expect(run.submit(command)).toBe(true);
    until(run, 60);
    const failed = waitingReadings(run.world).filter(r => r.what === 'change' && r.state === 'failed');
    const conflicts = failed.filter(r => r.conflict);
    expect(conflicts.length).toBe(1);
    expect(failed.some(r => !r.conflict)).toBe(true);
    const name = (part: number) => `unit tests ${part}`;
    const note = describeWaiting(conflicts[0]!, name);
    expect(note.title).toMatch(/^(Change \d+|\d+ changes), conflict caught at unit tests 10$/);
    const plain = failed.find(r => !r.conflict)!;
    expect(describeWaiting(plain, name).title).not.toContain('conflict');
    expect(describeWaiting(plain, name).key).not.toBe(note.key);
  });
});
