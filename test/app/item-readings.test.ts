import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { arrivalReadings, itemReadings, lineReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

function started(name: string, minutes: number): Run {
  const run = openRun(new Run(RULES, 1));
  for (const command of LAYOUTS.find(l => l.name === name)!.inputs) run.submit(command);
  for (let i = 0; i < minutes; i++) run.step();
  return run;
}

describe('lines of items', () => {
  test('with no wires every item of a day waits at its output, held, and a line names only its oldest items', () => {
    const run = started('unwired', 1440);
    const lines = lineReadings(run.world, 5);
    expect(lines.map(l => [l.part, l.port, l.place, l.count, l.size, l.items.length])).toEqual([
      [1, 'tickets', 'held', 12, 0, 5],
      [2, 'changes', 'held', 12, 0, 5],
    ]);
    const all = lineReadings(run.world, 100);
    expect(all[0]!.items.map(i => i.type)).toEqual(Array(12).fill('ticket'));
    expect(all[1]!.items.map(i => i.type)).toEqual(Array(12).fill('change'));
    // Oldest first.
    expect(all[0]!.items.map(i => i.id)).toEqual([...all[0]!.items.map(i => i.id)].sort((a, b) => a - b));
  });

  test('a queue that is full reads count equal to size, and the output behind it is leaving, not held', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'fixture', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'unit tests', x: 400, y: 0 });
    run.submit({ type: 'set', id: 1, setting: 'item', value: 1 });
    run.submit({ type: 'set', id: 1, setting: 'every', value: 1 });
    run.submit({ type: 'set', id: 1, setting: 'count', value: 100 });
    expect(run.submit({ type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' })).toBe(true);
    for (let i = 0; i < 60; i++) run.step();
    const lines = lineReadings(run.world, 8);
    const queue = lines.find(l => l.part === 2 && l.place === 'queued')!;
    expect(queue.port).toBe('in');
    expect(queue.count).toBe(queue.size);
    expect(lines.find(l => l.part === 2 && l.place === 'in work')).toBeDefined();
    const behind = lines.find(l => l.part === 1)!;
    expect(behind.place).toBe('leaving');
    expect(behind.count).toBeGreaterThan(0);
  });

  test('a part with nothing in it has no lines', () => {
    expect(lineReadings(started('one-worker', 100).world, 8)).toEqual([]);
  });
});

describe('what a player may know of an item', () => {
  test('a held change reads its type, number, place, attempt and kind, and never a hidden field', () => {
    const run = started('unwired', 1440);
    const id = lineReadings(run.world, 1).find(l => l.part === 2)!.items[0]!.id;
    const read = itemReadings(run.world, id);
    expect(read.map(r => r.key)).toEqual(['type', 'number', 'place', 'part', 'port', 'attempt', 'merged', 'kind']);
    expect(read.map(r => r.value)).toEqual(['change', id, 'held', 2, 'changes', 1, 'no', 'feature']);
    const keys = new Set(read.map(r => r.key));
    for (const hidden of ['correctness', 'fit', 'operability', 'maintainability', 'difficulty', 'need', 'report']) expect(keys.has(hidden)).toBe(false);
  });

  test('an item in work reads the minutes it has left, counting down', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'fixture', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'unit tests', x: 400, y: 0 });
    run.submit({ type: 'set', id: 1, setting: 'item', value: 1 });
    run.submit({ type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' });
    const left = (id: number) => itemReadings(run.world, id).find(r => r.key === 'minutes left')?.value;
    let id = 0;
    for (let i = 0; i < 120 && id === 0; i++) {
      run.step();
      id = lineReadings(run.world, 1).find(l => l.part === 2 && l.place === 'in work')?.items[0]?.id ?? 0;
    }
    expect(id).toBeGreaterThan(0);
    const first = left(id) as number;
    expect(first).toBeGreaterThan(0);
    run.step();
    expect(left(id)).toBe(first - 1);
  });

  test('an item that is not on the board reads nothing', () => {
    expect(itemReadings(started('unwired', 1440).world, 9999)).toEqual([]);
  });
});

describe('arrivals', () => {
  test('lists the items that went down a wire from a minute on, and none before it', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'fixture', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'fixture', x: 400, y: 0 });
    run.submit({ type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'in' });
    for (let i = 0; i < 200; i++) run.step();
    const recent = arrivalReadings(run.world, 150);
    expect(recent.length).toBeGreaterThan(0);
    expect(recent.every(a => a.t >= 150 && a.wire === 1 && a.type === 'ticket')).toBe(true);
    const all = arrivalReadings(run.world, 0);
    expect(all.length).toBeGreaterThan(recent.length);
    expect(all.map(a => a.t)).toEqual([...all.map(a => a.t)].sort((a, b) => a - b));
    expect(arrivalReadings(run.world, 200)).toEqual([]);
  });
});
