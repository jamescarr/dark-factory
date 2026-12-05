import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { parseCommand } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { partRow, type PartRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { flow } from '../../src/engine/systems/flow';

/** A worker that takes changes, works `time` minutes and holds `queue` waiting, with a done port nothing leaves by. */
const bench = (kind: string, time: number, queue: number): PartRow =>
  partRow({
    kind,
    role: 'worker',
    capacity: 1,
    time,
    ports: [
      { name: 'in', dir: 'in', carries: 'change', queue },
      { name: 'done', dir: 'out', carries: 'change' },
      { name: 'note', dir: 'out', carries: 'signal' },
    ],
  });

/** Takes signals only: two ports, so two taps can feed it without sharing one. */
const listener = partRow({
  kind: 'listener',
  role: 'sensor',
  ports: [
    { name: 'a in', dir: 'in', carries: 'signal', queue: 1 },
    { name: 'b in', dir: 'in', carries: 'signal', queue: 1 },
  ],
});

const rules = makeRules({
  parts: [RULES.parts.get('fixture')!, bench('quick', 1, 20), bench('slow', 1000, 1), listener],
  systems: [flow],
  acts: [],
});

const place = (kind: string): Command => ({ type: 'place', kind, x: 0, y: 0 });
const wire = (from: number, to: number): Command => ({ type: 'wire', from, fromPort: from === 1 ? 'changes' : 'done', to, toPort: 'in' });
const rule = (id: number, name: string): Command => ({ type: 'rule', id, port: 'changes', rule: name as never });
/** Fixture 1 makes `count` changes, one every `every` minutes, each with `fit` 0.4. */
const source = (every: number, count: number): Command[] => [
  place('fixture'),
  { type: 'set', id: 1, setting: 'item', value: 1 },
  { type: 'set', id: 1, setting: 'every', value: every },
  { type: 'set', id: 1, setting: 'count', value: count },
  { type: 'set', id: 1, setting: 'fit', value: 0.4 },
];

function build(commands: Command[]): Run {
  const run = new Run(rules, 1);
  for (const c of commands) if (!run.submit(c)) throw new Error(`refused ${JSON.stringify(c)}`);
  return run;
}

const advance = (run: Run, minutes: number) => {
  for (let i = 0; i < minutes; i++) run.step();
};

const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const targets = (run: Run) => events(run, 'item', 'queued').map(e => e.data.part);
const received = (run: Run, part: number) => run.world.stations.get(part)!.received;

describe('in turn', () => {
  test('deals a stream to its wires one after another, in the order they were drawn', () => {
    const run = build([...source(1, 9), place('quick'), place('quick'), place('quick'), wire(1, 4), wire(1, 2), wire(1, 3), rule(1, 'in turn')]);
    advance(run, 60);
    expect(targets(run)).toEqual([4, 2, 3, 4, 2, 3, 4, 2, 3]);
  });

  test('waits on a full queue where first free goes around it', () => {
    const wired = (name: string) => build([...source(1, 6), place('slow'), place('quick'), wire(1, 2), wire(1, 3), ...(name === 'first free' ? [] : [rule(1, name)])]);
    const turn = wired('in turn');
    advance(turn, 100);
    // The slow part takes one into work and one into its queue; its next turn finds it full and the line holds.
    expect(targets(turn)).toEqual([2, 3, 2, 3]);
    expect(turn.world.stations.get(1)!.outlets.get('changes')!.items.length).toBe(1);
    expect(turn.world.stations.get(1)!.made).toBe(5);

    const free = wired('first free');
    advance(free, 100);
    expect(targets(free)).toEqual([2, 2, 3, 3, 3, 3]);
  });

  test('the turn stays on the same wire when another is unwired, and wraps when its own wire goes', () => {
    const wires = [place('quick'), place('quick'), place('quick'), wire(1, 2), wire(1, 3), wire(1, 4)];
    const middle = build([...source(10, 6), ...wires, rule(1, 'in turn')]);
    advance(middle, 45);
    expect(targets(middle)).toEqual([2, 3, 4, 2]);
    // The next turn is the wire to 3. Dropping the wire to 2 must not skip it.
    expect(middle.submit({ type: 'unwire', id: 1 })).toBe(true);
    advance(middle, 25);
    expect(targets(middle)).toEqual([2, 3, 4, 2, 3, 4]);

    const last = build([...source(10, 6), ...wires, rule(1, 'in turn')]);
    advance(last, 25);
    expect(targets(last)).toEqual([2, 3]);
    // The next turn is the last wire; with it gone the turn wraps to the first.
    expect(last.submit({ type: 'unwire', id: 3 })).toBe(true);
    advance(last, 20);
    expect(targets(last)).toEqual([2, 3, 2, 3]);
  });
});

describe('by condition', () => {
  const below = (id: number, value: number): Command => ({ type: 'condition', id, condition: { fact: 'number', test: 'below', value } });

  test('sends each item to the first wire whose condition it meets', () => {
    const run = build([...source(1, 8), place('quick'), place('quick'), wire(1, 2), wire(1, 3), below(1, 5), rule(1, 'by condition')]);
    advance(run, 60);
    expect(targets(run)).toEqual([2, 2, 2, 2, 3, 3, 3, 3]);
  });

  test('an item no wire takes holds the line until the condition changes', () => {
    const run = build([...source(1, 5), place('quick'), wire(1, 2), below(1, 3), rule(1, 'by condition')]);
    advance(run, 60);
    expect(targets(run)).toEqual([2, 2]);
    expect(run.world.stations.get(1)!.made).toBe(3);
    expect(run.world.stations.get(1)!.outlets.get('changes')!.items.length).toBe(1);
    expect(run.submit({ type: 'condition', id: 1, condition: null })).toBe(true);
    advance(run, 60);
    expect(received(run, 2)).toBe(5);
  });

  test('at least is the other side of below', () => {
    const run = build([
      ...source(1, 6),
      place('quick'),
      place('quick'),
      wire(1, 2),
      wire(1, 3),
      { type: 'condition', id: 1, condition: { fact: 'number', test: 'at least', value: 5 } },
      rule(1, 'by condition'),
    ]);
    advance(run, 60);
    // The wire to 2 takes items 5 and 6; the wire to 3 has no condition and takes the rest.
    expect(targets(run)).toEqual([3, 3, 3, 3, 2, 2]);
  });

  test('a condition does nothing under another rule', () => {
    const run = build([...source(1, 4), place('quick'), place('quick'), wire(1, 2), wire(1, 3), below(1, 1)]);
    advance(run, 30);
    expect(targets(run)).toEqual([2, 2, 2, 2]);
  });
});

describe('copy to each', () => {
  test('puts a copy of each item down every wire, with the same quality', () => {
    const run = build([...source(1, 3), place('quick'), place('quick'), place('quick'), wire(1, 2), wire(1, 3), wire(1, 4), rule(1, 'copy to each')]);
    advance(run, 40);
    expect([2, 3, 4].map(p => received(run, p))).toEqual([3, 3, 3]);
    const changes = [...run.world.items.values()].filter(i => i.type === 'change');
    expect(changes.length).toBe(9);
    expect(changes.every(i => i.type === 'change' && i.quality.fit === 0.4 && i.quality.correctness === 1)).toBe(true);
    expect(new Set(changes.map(i => i.id)).size).toBe(9);
    const copied = events(run, 'item', 'copied');
    expect(copied.length).toBe(6);
    expect(new Set(copied.map(e => e.data.of))).toEqual(new Set([1, 4, 7]));
  });

  test('waits until every wire has room', () => {
    const run = build([...source(1, 5), place('quick'), place('slow'), wire(1, 2), wire(1, 3), rule(1, 'copy to each')]);
    advance(run, 100);
    // The slow part takes one into work and one into its queue; the third item waits whole, with no copy of it made.
    expect(received(run, 2)).toBe(2);
    expect(received(run, 3)).toBe(2);
    expect(events(run, 'item', 'copied').length).toBe(2);
    expect(run.world.stations.get(1)!.outlets.get('changes')!.items.length).toBe(1);
    expect(run.world.stations.get(1)!.made).toBe(3);
  });
});

describe('taps', () => {
  const base = (taps: Command[]) => [...source(10, 5), place('quick'), place('listener'), wire(1, 2), ...taps];
  const tapPart: Command = { type: 'tap', on: 'part', target: 2, to: 3, toPort: 'a in' };
  const tapWire: Command = { type: 'tap', on: 'wire', target: 1, to: 3, toPort: 'b in' };
  const work = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' || e.kind === 'cost');

  test('leave every work event as it was', () => {
    const bare = build(base([]));
    const tapped = build(base([tapPart, tapWire]));
    advance(bare, 100);
    advance(tapped, 100);
    expect(work(tapped)).toEqual(work(bare));
    expect(work(bare).length).toBeGreaterThan(10);
    expect(tapped.world.stations.get(2)!.received).toBe(bare.world.stations.get(2)!.received);
    expect(tapped.digest).not.toBe(bare.digest);
  });

  test('report a part by what it holds and a wire by what has gone down it, only when it changes', () => {
    const run = build(base([tapPart, tapWire]));
    advance(run, 100);
    const signals = events(run, 'signal');
    const of = (tap: number) => signals.filter(e => e.data.tap === tap).map(e => [e.t, e.data.value]);
    expect(of(1)).toEqual([[0, 0], [11, 1], [21, 2], [31, 3], [41, 4], [51, 5]]);
    expect(of(2)).toEqual([[0, 0], [11, 1], [21, 2], [31, 3], [41, 4], [51, 5]]);
    expect(signals.every(e => e.data.part === 3)).toBe(true);
    expect(run.world.stations.get(3)!.signals.get('a in')).toBe(5);
    expect(run.world.stations.get(3)!.signals.get('b in')).toBe(5);
  });

  test('go with the part or the wire they read, or the part they feed', () => {
    const wireGone = build(base([tapPart, tapWire]));
    expect(wireGone.submit({ type: 'unwire', id: 1 })).toBe(true);
    expect([...wireGone.world.taps.values()].map(t => t.on)).toEqual(['part']);

    // Taking the source off the board takes its wire, and the wire's tap, with it.
    const readGone = build(base([tapPart, tapWire]));
    expect(readGone.submit({ type: 'remove', id: 1 })).toBe(true);
    expect([...readGone.world.taps.values()].map(t => t.on)).toEqual(['part']);

    const feedGone = build(base([tapPart, tapWire]));
    expect(feedGone.submit({ type: 'remove', id: 3 })).toBe(true);
    expect(feedGone.world.taps.size).toBe(0);
    advance(feedGone, 50);
    expect(events(feedGone, 'signal')).toEqual([]);

    const cut = build(base([tapPart, tapWire]));
    expect(cut.submit({ type: 'untap', id: 1 })).toBe(true);
    expect([...cut.world.taps.keys()]).toEqual([2]);
  });
});

describe('edits that are refused', () => {
  test('leave the world, the log and the save as they were', () => {
    const run = build([...source(10, 3), place('quick'), place('listener'), wire(1, 2), { type: 'tap', on: 'part', target: 2, to: 3, toPort: 'a in' }]);
    const state = () => ({ digest: run.digest, saved: run.inputs.length, taps: run.world.taps.size, next: run.world.nextTapId });
    const before = state();
    const refused: Command[] = [
      rule(9, 'in turn'),
      { type: 'rule', id: 1, port: 'nope', rule: 'in turn' },
      rule(1, 'first free'),
      { type: 'rule', id: 2, port: 'note', rule: 'in turn' },
      { type: 'rule', id: 1, port: 'changes', rule: 'at random' as never },
      { type: 'condition', id: 9, condition: null },
      { type: 'condition', id: 1, condition: null },
      { type: 'condition', id: 1, condition: { fact: 'correctness', test: 'below', value: 1 } },
      { type: 'condition', id: 1, condition: { fact: 'number', test: 'below', value: Number.NaN } },
      { type: 'tap', on: 'part', target: 9, to: 3, toPort: 'a in' },
      { type: 'tap', on: 'wire', target: 9, to: 3, toPort: 'a in' },
      { type: 'tap', on: 'part', target: 2, to: 9, toPort: 'a in' },
      { type: 'tap', on: 'part', target: 2, to: 3, toPort: 'nope' },
      { type: 'tap', on: 'part', target: 2, to: 2, toPort: 'in' },
      { type: 'tap', on: 'part', target: 2, to: 3, toPort: 'a in' },
      { type: 'untap', id: 9 },
    ];
    for (const command of refused) expect(run.submit(command)).toBe(false);
    expect(state()).toEqual(before);
  });

  test('a signal wire carries no items, so it takes no condition and no tap', () => {
    const run = build([place('quick'), place('listener'), { type: 'wire', from: 1, fromPort: 'note', to: 2, toPort: 'a in' }]);
    expect(run.submit({ type: 'condition', id: 1, condition: { fact: 'number', test: 'below', value: 1 } })).toBe(false);
    expect(run.submit({ type: 'tap', on: 'wire', target: 1, to: 2, toPort: 'b in' })).toBe(false);
  });
});

describe('saved commands', () => {
  test('parse, and a damaged one does not', () => {
    const ok: Command[] = [
      { type: 'rule', id: 1, port: 'changes', rule: 'copy to each' },
      { type: 'condition', id: 2, condition: { fact: 'number', test: 'at least', value: 3.5 } },
      { type: 'condition', id: 2, condition: null },
      { type: 'tap', on: 'wire', target: 2, to: 3, toPort: 'a in' },
      { type: 'untap', id: 1 },
    ];
    for (const command of ok) expect(parseCommand(JSON.parse(JSON.stringify(command)))).toEqual(command);
    expect(parseCommand({ type: 'rule', id: 1, port: 'changes', rule: 'extra', x: 1 })).toBeNull();
    expect(parseCommand({ type: 'rule', id: 1.5, port: 'changes', rule: 'in turn' })).toBeNull();
    expect(parseCommand({ type: 'condition', id: 1 })).toBeNull();
    expect(parseCommand({ type: 'condition', id: 1, condition: { fact: 'number', test: 'about', value: 1 } })).toBeNull();
    expect(parseCommand({ type: 'condition', id: 1, condition: { fact: 'number', test: 'below', value: Infinity } })).toBeNull();
    expect(parseCommand({ type: 'tap', on: 'sky', target: 1, to: 2, toPort: 'a in' })).toBeNull();
    expect(parseCommand({ type: 'tap', on: 'part', target: 1, to: 2 })).toBeNull();
    expect(parseCommand({ type: 'untap', id: 'x' })).toBeNull();
    expect(parseCommand({ type: 'rule', id: 1, port: 'changes', rule: 'in turn', extra: 1 })).toEqual({ type: 'rule', id: 1, port: 'changes', rule: 'in turn' });
  });

  test('rules, conditions and taps replay from the saved text to the same digest and the same readings', () => {
    const run = build([
      ...source(3, 15),
      place('quick'),
      place('quick'),
      place('listener'),
      wire(1, 2),
      wire(1, 3),
      { type: 'tap', on: 'wire', target: 2, to: 4, toPort: 'a in' },
      rule(1, 'by condition'),
      { type: 'condition', id: 1, condition: { fact: 'number', test: 'below', value: 5 } },
    ]);
    advance(run, 30);
    expect(run.submit(rule(1, 'copy to each'))).toBe(true);
    advance(run, 30);
    expect(run.submit(rule(1, 'in turn'))).toBe(true);
    advance(run, 30);
    const again = restore(rules, parseSave(JSON.stringify(run.save()))!)!;
    expect(again.digest).toBe(run.digest);
    expect(received(again, 2)).toBe(received(run, 2));
    expect(again.world.stations.get(4)!.signals).toEqual(run.world.stations.get(4)!.signals);
  });
});

describe('the fan-in-turn layout', () => {
  test('three receivers end with three equal counts', () => {
    const layout = LAYOUTS.find(l => l.name === 'fan-in-turn')!;
    const result = play(RULES, { layout, bot: BOTS.find(b => b.name === 'idle')!, days: 1, seed: 1 });
    expect(result.lines).toContain('received: 4 4 4');
    expect(result.replayMatches).toBe(true);
  });
});
