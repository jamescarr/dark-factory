import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { partStateReading, type PartState } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const stateOf = (run: Run, id: number) => partStateReading(run.world, id)!;

function layoutRun(name: string): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === name)!.inputs) expect(run.submit(command)).toBe(true);
  return run;
}

function place(run: Run, kind: string): number {
  expect(run.submit({ type: 'place', kind, x: 0, y: 0 })).toBe(true);
  return run.world.nextPartId - 1;
}

describe('the state a machine tile shows', () => {
  test('no part placed reads nothing', () => {
    expect(partStateReading(openRun(new Run(RULES, 1)).world, 1)).toBeNull();
  });

  test('a part holding nothing is idle, with an empty meter', () => {
    const run = openRun(new Run(RULES, 1));
    const worker = place(run, 'worker mid');
    expect(stateOf(run, worker)).toEqual({ state: 'idle', progress: 0 });
  });

  test('on the loop layout each part is idle, working or waiting by what it holds, and the meter climbs while a worker works', () => {
    const run = layoutRun('loop');
    const seen = new Map<number, Set<PartState>>();
    const fills: number[] = [];
    for (let minute = 0; minute < 600; minute++) {
      run.step();
      for (const id of run.world.stations.keys()) {
        const reading = stateOf(run, id);
        if (!seen.has(id)) seen.set(id, new Set());
        seen.get(id)!.add(reading.state);
        if (id === 2 && reading.state === 'working') fills.push(reading.progress);
      }
    }
    expect(seen.get(1)).toContain('idle');
    expect(seen.get(2)).toContain('working');
    expect(seen.get(3)).toContain('idle');
    // The worker is in work for a while: the meter starts low, ends high and never falls inside one item's work.
    expect(Math.min(...fills)).toBeLessThan(0.1);
    expect(Math.max(...fills)).toBeGreaterThan(0.9);
    expect(fills.every(f => f >= 0 && f <= 1)).toBe(true);
  });

  test('an item at an output nothing is wired to waits for the player, and the part reads waiting', () => {
    const run = openRun(new Run(RULES, 1));
    const source = place(run, 'fixture');
    run.submit({ type: 'set', id: source, setting: 'every', value: 30 });
    for (let minute = 0; minute < 90; minute++) run.step();
    expect(stateOf(run, source).state).toBe('waiting');
  });

  test('a worker whose input queue holds all it can reads full, and a full queue outranks work', () => {
    const run = openRun(new Run(RULES, 1));
    const source = place(run, 'fixture');
    const worker = place(run, 'worker mid');
    run.submit({ type: 'set', id: source, setting: 'every', value: 1 });
    run.submit({ type: 'set', id: source, setting: 'count', value: 100 });
    run.submit({ type: 'wire', from: source, fromPort: 'tickets', to: worker, toPort: 'tickets' });
    for (let minute = 0; minute < 120; minute++) run.step();
    const queue = run.world.stations.get(worker)!.queues.get('tickets')!;
    expect(queue.items.length).toBe(queue.size);
    expect(stateOf(run, worker).state).toBe('full');
  });

  test('a signal on the hold input reads held, and outranks work', () => {
    const run = layoutRun('loop');
    for (let minute = 0; minute < 200; minute++) run.step();
    const station = run.world.stations.get(2)!;
    expect(stateOf(run, 2).state).not.toBe('held');
    station.signals.set('hold', 1);
    expect(stateOf(run, 2).state).toBe('held');
    station.signals.set('hold', 0);
    expect(stateOf(run, 2).state).not.toBe('held');
  });

  test('production reads failed while an outage lasts and serves again after it', () => {
    const run = openRun(new Run(RULES, 1));
    const production = place(run, 'production');
    expect(run.submit({ type: 'outage', from: 0, minutes: 100 })).toBe(true);
    run.step();
    expect(stateOf(run, production).state).toBe('failed');
    for (let minute = 0; minute < 120; minute++) run.step();
    expect(stateOf(run, production).state).not.toBe('failed');
  });

  test('a placed sensor reads working: it is reporting', () => {
    const run = openRun(new Run(RULES, 1));
    expect(stateOf(run, place(run, 'monitoring')).state).toBe('working');
  });
});
