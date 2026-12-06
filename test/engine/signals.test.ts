import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';
import { HOLD, LEVEL, TEST } from '../../src/engine/signal';

const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const advance = (run: Run, minutes: number) => {
  for (let i = 0; i < minutes; i++) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });

/**
 * Part 1 makes 8 changes, one every 14 minutes, for part 3, a `merge`. Part 2 makes 3 changes and
 * keeps them, so a tap on it reads 3 from minute 15 on. Part 4, a `threshold`, reads that tap and
 * its output goes to the merge's `hold`. `level` and `test` are the threshold's settings.
 */
function bench(level: number, test: number, tapped = true): Run {
  const run = new Run(RULES, 1);
  send(
    run,
    { type: 'open' },
    { type: 'deck', dealt: false },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'merge', x: 240, y: 0 },
    { type: 'place', kind: 'threshold', x: 240, y: 160 },
    set(1, 'item', 1),
    set(1, 'every', 14),
    set(1, 'count', 8),
    set(2, 'item', 1),
    set(2, 'every', 5),
    set(2, 'count', 3),
    set(4, 'level', level),
    { type: 'wire', from: 1, fromPort: 'changes', to: 3, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'out', to: 3, toPort: 'hold' },
  );
  if (test !== 0) send(run, set(4, 'test', test));
  if (tapped) send(run, { type: 'tap', on: 'part', target: 2, to: 4, toPort: 'in' });
  return run;
}

const merge = (run: Run) => run.world.stations.get(3)!;
const itemEvents = (run: Run, op: string) => events(run, 'item').filter(e => e.data.op === op && e.data.part === 3);

describe('hold', () => {
  test('stops a part starting work; what is in work finishes and the queue holds work upstream', () => {
    const run = bench(3, 0);
    advance(run, 200);
    const hold = events(run, 'signal').find(e => e.data.part === 3 && e.data.port === 'hold' && e.data.value === 1)!;
    expect(hold).toBeDefined();
    // The merge started its first change before the hold landed and finished it after.
    const started = itemEvents(run, 'started');
    expect(started).toHaveLength(1);
    expect(started[0]!.t).toBeLessThanOrEqual(hold.t);
    expect(itemEvents(run, 'merged')).toHaveLength(1);
    expect(itemEvents(run, 'merged')[0]!.t).toBeGreaterThan(hold.t);
    // The rest wait: the merge's queue is full and the source's output holds what is left.
    expect(merge(run).queues.get('in')!.items).toHaveLength(4);
    expect(merge(run).work).toHaveLength(0);
    expect(run.world.stations.get(1)!.outlets.get('changes')!.items.length).toBeGreaterThan(0);
  });

  test('lets go when what feeds it is gone, and the waiting work goes through', () => {
    const run = bench(3, 0);
    advance(run, 100);
    expect(merge(run).signals.get('hold')).toBe(1);
    send(run, { type: 'untap', id: 1 });
    // The threshold finds its input gone on the next minute and sends 0.
    advance(run, 1);
    expect(merge(run).signals.get('hold')).toBe(0);
    advance(run, 200);
    expect(itemEvents(run, 'merged')).toHaveLength(8);
    expect(merge(run).queues.get('in')!.items).toHaveLength(0);
  });

  test('reads nothing, and holds nothing, once the wire that carried it is removed', () => {
    const run = bench(3, 0);
    advance(run, 100);
    const wire = [...run.world.wires.values()].find(w => w.toPort === 'hold')!;
    send(run, { type: 'unwire', id: wire.id });
    expect(merge(run).signals.has('hold')).toBe(false);
    advance(run, 200);
    expect(itemEvents(run, 'merged')).toHaveLength(8);
  });

  test('a signal input with several wires reads the largest', () => {
    const run = bench(3, 0);
    // A second threshold, fed by nothing, sends 0 down its own wire to the same input.
    send(run, { type: 'place', kind: 'threshold', x: 480, y: 160 }, { type: 'wire', from: 5, fromPort: 'out', to: 3, toPort: 'hold' });
    advance(run, 100);
    const wires = [...run.world.wires.values()].filter(w => w.toPort === 'hold');
    expect(wires.map(w => w.value).sort()).toEqual([0, 1]);
    expect(merge(run).signals.get('hold')).toBe(1);
  });

  test('also stops the act that would start a run by hand', () => {
    const run = new Run(RULES, 1);
    send(
      run,
      { type: 'open' },
      { type: 'place', kind: 'worker cheap', x: 0, y: 0 },
      { type: 'place', kind: 'threshold', x: 240, y: 0 },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      set(2, 'level', 0),
      { type: 'tap', on: 'part', target: 3, to: 2, toPort: 'in' },
      { type: 'wire', from: 2, fromPort: 'out', to: 1, toPort: 'hold' },
    );
    advance(run, 5);
    expect(run.world.stations.get(1)!.signals.get('hold')).toBe(1);
    expect(RULES.acts.get('prompt')!.refuses(run.world, { part: 1 })).toBe(REASONS.heldBySignal);
    send(run, { type: 'untap', id: 1 });
    advance(run, 2);
    expect(RULES.acts.get('prompt')!.refuses(run.world, { part: 1 })).toBeNull();
  });
});

describe('the threshold part', () => {
  test('sends 1 while its input is at least the level, 0 below it', () => {
    const run = bench(3, 0);
    advance(run, 10);
    // Two of the three changes are made: the tap reads 2, under the level.
    expect(merge(run).signals.get('hold')).toBe(0);
    advance(run, 10);
    expect(merge(run).signals.get('hold')).toBe(1);
  });

  test('under `below` sends 1 while its input is under the level', () => {
    const run = bench(3, 1);
    advance(run, 10);
    expect(merge(run).signals.get('hold')).toBe(1);
    advance(run, 10);
    expect(merge(run).signals.get('hold')).toBe(0);
  });

  test('with nothing wired to its input sends 0, whatever its test says', () => {
    for (const test of [0, 1]) {
      const run = bench(5, test, false);
      advance(run, 200);
      expect(merge(run).signals.get('hold')).toBe(0);
      expect(itemEvents(run, 'merged')).toHaveLength(8);
    }
  });
});

describe('rows', () => {
  const ok = (spec: Parameters<typeof partRow>[0]) => () => checkRow(partRow(spec));
  const work = { name: 'in', dir: 'in', carries: 'change', queue: 1 } as const;
  const done = { name: 'done', dir: 'out', carries: 'change' } as const;
  const signalIn = { name: 'in', dir: 'in', carries: 'signal', queue: 1 } as const;
  const signalOut = { name: 'out', dir: 'out', carries: 'signal' } as const;

  test('a hold input is a signal input on a part that takes work', () => {
    expect(ok({ kind: 'x', role: 'gate', ports: [work, done, HOLD] })).not.toThrow();
    expect(ok({ kind: 'x', role: 'gate', ports: [work, done, { ...HOLD, carries: 'change' }] })).toThrow('hold is a signal input');
    expect(ok({ kind: 'x', role: 'gate', ports: [work, done, { name: 'hold', dir: 'out', carries: 'signal' }] })).toThrow('hold is a signal input');
    expect(ok({ kind: 'x', role: 'controller', ports: [signalOut, HOLD] })).toThrow('only a part that takes work has a hold input');
  });

  test('a part that compares has one signal in, one signal out, and level and test settings', () => {
    const spec = { kind: 'x', role: 'controller', compares: true, ports: [signalIn, signalOut], settings: [LEVEL, TEST] } as const;
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, ports: [signalIn] })).toThrow('one signal input and one signal output');
    expect(ok({ ...spec, ports: [signalIn, signalOut, { ...signalOut, name: 'again' }] })).toThrow('one signal input and one signal output');
    expect(ok({ ...spec, ports: [work, done, signalOut] })).toThrow('one signal input and one signal output');
    expect(ok({ ...spec, settings: [TEST] })).toThrow('a part that compares has a level setting');
    expect(ok({ ...spec, settings: [LEVEL] })).toThrow('a part that compares has a test setting');
  });

  test('the workers, the refinement, the planner, join, merge and deploy list a hold input and nothing else does', () => {
    const holding = [...RULES.parts.values()].filter(row => row.ports.some(p => p.name === 'hold')).map(row => row.kind);
    expect(holding.sort()).toEqual(['deploy', 'join', 'merge', 'planner', 'refinement', 'worker cheap', 'worker mid', 'worker top']);
  });
});

describe('the freeze-on-alert layout', () => {
  const layout = LAYOUTS.find(l => l.name === 'freeze-on-alert')!;
  const idle = BOTS.find(b => b.name === 'idle')!;
  const reading = (lines: readonly string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.split(': ')[1]);
  const days = (inputs: readonly Command[]) => play(RULES, { layout: { name: 'x', inputs }, bot: idle, days: 60, seed: 1 });

  test('no release goes live while a found incident is open, and the deploy is held', () => {
    const { lines, replayMatches } = play(RULES, { layout, bot: idle, days: 60, seed: 1 });
    expect(replayMatches).toBe(true);
    expect(reading(lines, 'deploys during a found incident')).toBe(0);
    expect(reading(lines, 'minutes held')).toBeGreaterThan(0);
  });

  test('with the wire into hold removed releases go live through incidents', () => {
    const unwired = layout.inputs.filter(c => !(c.type === 'wire' && c.toPort === 'hold'));
    expect(unwired).toHaveLength(layout.inputs.length - 1);
    const { lines } = days(unwired);
    expect(reading(lines, 'deploys during a found incident')).toBeGreaterThan(0);
    expect(reading(lines, 'minutes held')).toBe(0);
  });

  test('removing the wire while the deploy is held lets it ship again', () => {
    const run = new Run(RULES, 1);
    for (const c of layout.inputs) send(run, c);
    advance(run, 30 * 1440);
    const held = run.world.stations.get(5)!;
    expect(held.signals.get('hold')).toBe(1);
    const shipped = () => events(run, 'deploy').filter(e => e.data.op === 'live').length;
    const before = shipped();
    advance(run, 5 * 1440);
    expect(shipped()).toBe(before);
    const wire = [...run.world.wires.values()].find(w => w.toPort === 'hold')!;
    send(run, { type: 'unwire', id: wire.id });
    advance(run, 5 * 1440);
    expect(shipped()).toBeGreaterThan(before);
  });
});
