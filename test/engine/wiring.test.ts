import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { heldForPlayer } from '../../src/engine/factory';
import type { Command } from '../../src/engine/input';
import { parseCommand } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, type PartRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { flow } from '../../src/engine/systems/flow';

/** A worker that takes changes, works for `time` minutes, `capacity` at a time, and bills `cost` per item. */
const bench = (time = 10, cost = 0, capacity = 1, queue = 2): PartRow =>
  partRow({
    kind: 'bench',
    role: 'worker',
    capacity,
    time,
    cost,
    ports: [
      { name: 'in', dir: 'in', carries: 'change', queue },
      { name: 'done', dir: 'out', carries: 'change' },
      { name: 'ticket in', dir: 'in', carries: 'ticket', queue: 1 },
      { name: 'note', dir: 'out', carries: 'signal' },
      { name: 'note in', dir: 'in', carries: 'signal', queue: 1 },
    ],
  });

const rulesOf = (row: PartRow = bench()) => makeRules({ parts: [RULES.parts.get('fixture')!, row], systems: [flow], acts: [] });

const place = (kind: string, y = 0): Command => ({ type: 'place', kind, x: 0, y });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });
/** Fixture 1 makes changes every `every` minutes, `count` in all. */
const source = (every: number, count: number): Command[] => [
  place('fixture'),
  { type: 'set', id: 1, setting: 'item', value: 1 },
  { type: 'set', id: 1, setting: 'every', value: every },
  { type: 'set', id: 1, setting: 'count', value: count },
];

function build(rules: ReturnType<typeof rulesOf>, commands: Command[]): Run {
  const run = new Run(rules, 1);
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

const advance = (run: Run, minutes: number) => {
  for (let i = 0; i < minutes; i++) run.step();
};

const events = (run: Run, op: string) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === op);
const held = (run: Run, part: number, port: string) => run.world.stations.get(part)!.outlets.get(port)!.items.length;

describe('a factory with no wires', () => {
  test('runs, and every item ends up held for the player', () => {
    const layout = LAYOUTS.find(l => l.name === 'unwired')!;
    const result = play(RULES, { layout, bot: BOTS.find(b => b.name === 'idle')!, days: 1, seed: 1 });
    const line = result.lines.find(l => l.startsWith('held for player:'))!;
    const [, n, total] = /^held for player: (\d+) of (\d+)$/.exec(line)!;
    expect(Number(n)).toBeGreaterThan(0);
    expect(n).toBe(total!);
    expect(result.replayMatches).toBe(true);
  });

  test('placed workers with nothing wired to them never start, and nothing is lost', () => {
    const run = build(rulesOf(), [...source(10, 5), place('bench')]);
    advance(run, 200);
    expect(heldForPlayer(run.world)).toBe(5);
    expect(run.world.items.size).toBe(5);
    expect(events(run, 'started')).toEqual([]);
  });
});

describe('the wiring rule', () => {
  const two = () => build(rulesOf(), [place('fixture'), place('bench'), place('bench'), place('fixture')]);

  test('a wire joins two ports that carry the same thing, out to in', () => {
    const run = two();
    expect(run.submit(wire(1, 'changes', 2, 'in'))).toBe(true);
    expect(run.submit(wire(1, 'tickets', 2, 'ticket in'))).toBe(true);
    expect(run.submit(wire(2, 'note', 3, 'note in'))).toBe(true);
  });

  test('other types, wrong directions, missing ports and parts and repeats are refused and leave no trace', () => {
    const run = two();
    run.submit(wire(1, 'changes', 2, 'in'));
    const before = { digest: run.digest, saved: run.inputs.length, wires: run.world.wires.size, next: run.world.nextWireId };
    for (const bad of [
      wire(1, 'tickets', 2, 'in'),
      wire(1, 'changes', 2, 'ticket in'),
      wire(1, 'changes', 2, 'note in'),
      wire(2, 'in', 3, 'in'),
      wire(1, 'changes', 1, 'changes'),
      wire(2, 'done', 3, 'done'),
      wire(1, 'nope', 2, 'in'),
      wire(1, 'changes', 2, 'nope'),
      wire(1, 'changes', 9, 'in'),
      wire(9, 'changes', 2, 'in'),
      wire(1, 'changes', 2, 'in'),
    ]) {
      expect(run.submit(bad)).toBe(false);
    }
    expect(run.submit({ type: 'unwire', id: 9 })).toBe(false);
    expect({ digest: run.digest, saved: run.inputs.length, wires: run.world.wires.size, next: run.world.nextWireId }).toEqual(before);
  });

  test('a port takes many wires in and out, and a loop onto itself is legal', () => {
    const run = build(rulesOf(), [place('fixture'), place('fixture'), place('bench'), place('bench')]);
    for (const c of [
      wire(1, 'changes', 3, 'in'),
      wire(1, 'changes', 4, 'in'),
      wire(2, 'changes', 3, 'in'),
      wire(3, 'done', 3, 'in'),
      wire(3, 'done', 4, 'in'),
      wire(4, 'done', 3, 'in'),
    ]) {
      expect(run.submit(c)).toBe(true);
    }
    expect(run.world.stations.get(1)!.outlets.get('changes')!.wires.length).toBe(2);
    expect(run.world.wires.size).toBe(6);
  });
});

describe('flow', () => {
  test('an item queues, works for the row’s time, and is held at done', () => {
    const run = build(rulesOf(bench(10)), [...source(1, 1), place('bench'), wire(1, 'changes', 2, 'in')]);
    advance(run, 40);
    const at = (op: string) => events(run, op).map(e => e.t);
    expect(at('made')).toEqual([1]);
    expect(at('queued')).toEqual([2]);
    expect(at('started')).toEqual([2]);
    expect(at('out')).toEqual([12]);
    expect(held(run, 2, 'done')).toBe(1);
    expect(heldForPlayer(run.world)).toBe(1);
  });

  test('a worker bills its cost for each item it starts, to its account', () => {
    const run = build(rulesOf(bench(5, 3)), [...source(1, 4), place('bench'), wire(1, 'changes', 2, 'in')]);
    advance(run, 100);
    const bills = run.world.log.events.filter(e => e.kind === 'cost');
    expect(bills.length).toBe(4);
    expect(bills.every(b => b.data.amount === 3 && b.data.account === 'tokens' && b.data.source === 'bench')).toBe(true);
    expect(run.world.money.cost).toBe(12);
  });

  test('capacity is how many items a part works at once', () => {
    const run = build(rulesOf(bench(100, 0, 2, 5)), [...source(1, 4), place('bench'), wire(1, 'changes', 2, 'in')]);
    advance(run, 20);
    expect(run.world.stations.get(2)!.work.length).toBe(2);
    expect(run.world.stations.get(2)!.queues.get('in')!.items.length).toBe(2);
  });

  test('a full queue holds work upstream: the part and the source behind it stall, and nothing is lost', () => {
    // The first bench is slow and its queue holds 1; the source makes an item a minute.
    const run = build(rulesOf(bench(1000, 0, 1, 1)), [...source(1, 10), place('bench'), wire(1, 'changes', 2, 'in')]);
    advance(run, 100);
    expect(run.world.stations.get(2)!.work.length).toBe(1);
    expect(run.world.stations.get(2)!.queues.get('in')!.items.length).toBe(1);
    // One item in work, one queued, one waiting at the source's output: it stops making.
    expect(held(run, 1, 'changes')).toBe(1);
    expect(run.world.stations.get(1)!.made).toBe(3);
    expect(run.world.items.size).toBe(3);
    // Wired outputs are not the player's to hold.
    expect(heldForPlayer(run.world)).toBe(0);
  });

  test('a stall spreads back through a chain, and unwiring hands the stuck items to the player', () => {
    const run = build(rulesOf(bench(1000, 0, 1, 1)), [
      ...source(1, 10),
      place('bench'),
      place('bench'),
      wire(1, 'changes', 2, 'in'),
      wire(2, 'done', 3, 'in'),
    ]);
    advance(run, 3000);
    // Only the last bench's finished item is the player's: its done port has no wire.
    expect(heldForPlayer(run.world)).toBe(held(run, 3, 'done'));
    expect(held(run, 3, 'done')).toBe(1);
    expect(held(run, 1, 'changes')).toBeGreaterThan(0);
    expect(run.world.stations.get(1)!.made).toBeLessThan(10);
    const wireId = [...run.world.wires.values()].find(w => w.from === 1)!.id;
    expect(run.submit({ type: 'unwire', id: wireId })).toBe(true);
    expect(heldForPlayer(run.world)).toBe(held(run, 1, 'changes') + held(run, 3, 'done'));
    advance(run, 30);
    // The source is no longer stalled, and everything it makes is held.
    expect(run.world.stations.get(1)!.made).toBeGreaterThan(5);
  });

  test('an output with several wires sends each item to the first wire whose queue has room', () => {
    const run = build(rulesOf(bench(1000, 0, 1, 1)), [
      ...source(1, 3),
      place('bench'),
      place('bench'),
      wire(1, 'changes', 2, 'in'),
      wire(1, 'changes', 3, 'in'),
    ]);
    advance(run, 20);
    const to = events(run, 'queued').map(e => e.data.part);
    // Bench 2 takes the first and starts it, so its queue is free for the second; the third finds bench 2 full.
    expect(to).toEqual([2, 2, 3]);
  });

  test('many wires into one port interleave by arrival', () => {
    const run = build(rulesOf(bench(1, 0, 1, 10)), [
      ...source(2, 3),
      place('fixture'),
      { type: 'set', id: 2, setting: 'item', value: 1 },
      { type: 'set', id: 2, setting: 'every', value: 3 },
      { type: 'set', id: 2, setting: 'count', value: 3 },
      place('bench'),
      wire(1, 'changes', 3, 'in'),
      wire(2, 'changes', 3, 'in'),
    ]);
    advance(run, 30);
    expect(events(run, 'started').length).toBe(6);
    expect(held(run, 3, 'done')).toBe(6);
  });

  test('a loop keeps its item circulating and every other item stays accounted for', () => {
    const run = build(rulesOf(bench(3)), [
      ...source(1, 1),
      place('bench'),
      wire(1, 'changes', 2, 'in'),
      wire(2, 'done', 2, 'in'),
    ]);
    advance(run, 100);
    expect(events(run, 'started').length).toBeGreaterThan(20);
    expect(run.world.items.size).toBe(1);
    expect(heldForPlayer(run.world)).toBe(0);
  });

  test('a scripted change carries the four quality fields from its settings, a ticket none', () => {
    const run = build(rulesOf(), [
      place('fixture'),
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'fit', value: 0.4 },
      { type: 'set', id: 1, setting: 'correctness', value: 0.75 },
      place('fixture'),
    ]);
    advance(run, 61);
    const change = [...run.world.items.values()].find(i => i.type === 'change')!;
    expect(change).toMatchObject({ quality: { correctness: 0.75, fit: 0.4, operability: 1, maintainability: 1 } });
    const ticket = [...run.world.items.values()].find(i => i.type === 'ticket')!;
    expect(ticket).toEqual({ id: ticket.id, type: 'ticket', difficulty: 0.5, size: 'small', clarity: 1, kind: 'feature' });
  });
});

describe('edits', () => {
  test('a setting that is off its grid, out of range, unknown or unchanged is refused', () => {
    const run = build(rulesOf(), [place('fixture')]);
    const set = (setting: string, value: number): Command => ({ type: 'set', id: 1, setting, value });
    expect(run.submit(set('fit', 0.42))).toBe(false);
    expect(run.submit(set('fit', 1.5))).toBe(false);
    expect(run.submit(set('item', 3))).toBe(false);
    expect(run.submit(set('nope', 1))).toBe(false);
    expect(run.submit(set('fit', 1))).toBe(false);
    expect(run.submit({ type: 'set', id: 7, setting: 'fit', value: 0.5 })).toBe(false);
    expect(run.submit(set('fit', 0.5))).toBe(true);
    expect(run.world.stations.get(1)!.settings.fit).toBe(0.5);
  });

  test('removing a part discards its items and drops its wires', () => {
    const run = build(rulesOf(bench(1000, 0, 1, 2)), [...source(1, 5), place('bench'), place('bench'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 3, 'in')]);
    advance(run, 20);
    const before = run.world.items.size;
    // Two queued and one in work at the bench, one waiting at the stalled source.
    expect(before).toBe(4);
    const inBench = run.world.stations.get(2)!;
    const mine = inBench.work.length + inBench.queues.get('in')!.items.length;
    expect(mine).toBeGreaterThan(0);
    expect(run.submit({ type: 'remove', id: 2 })).toBe(true);
    expect(run.world.wires.size).toBe(0);
    expect(run.world.stations.has(2)).toBe(false);
    expect(run.world.items.size).toBe(before - mine);
    expect(events(run, 'discarded').length).toBe(mine);
    // The source now has no wire: what it still holds is the player's.
    expect(heldForPlayer(run.world)).toBe(held(run, 1, 'changes'));
  });

  test('wires, settings and removals replay from the saved text to the same digest', () => {
    const run = build(rulesOf(bench(7, 1)), [
      ...source(5, 6),
      place('bench'),
      place('bench'),
      wire(1, 'changes', 2, 'in'),
      wire(2, 'done', 3, 'in'),
    ]);
    advance(run, 50);
    expect(run.submit({ type: 'set', id: 2, setting: 'nope', value: 1 })).toBe(false);
    expect(run.submit({ type: 'unwire', id: 2 })).toBe(true);
    advance(run, 50);
    expect(run.submit({ type: 'remove', id: 3 })).toBe(true);
    advance(run, 50);
    const again = restore(run.world.rules, parseSave(JSON.stringify(run.save()))!)!;
    expect(again.digest).toBe(run.digest);
    expect(heldForPlayer(again.world)).toBe(heldForPlayer(run.world));
  });

  test('a wire, an unwire or a setting that differs changes the digest', () => {
    const digest = (extra: Command[]) => {
      const run = build(rulesOf(), [...source(5, 3), place('bench'), ...extra]);
      advance(run, 30);
      return run.digest;
    };
    const base = digest([wire(1, 'changes', 2, 'in')]);
    expect(digest([])).not.toBe(base);
    expect(digest([wire(1, 'changes', 2, 'in'), { type: 'set', id: 1, setting: 'fit', value: 0.5 }])).not.toBe(base);
  });

  test('damaged wiring commands do not parse, and extra fields are dropped', () => {
    expect(parseCommand({ type: 'wire', from: 1, fromPort: 'a', to: 2 })).toBeNull();
    expect(parseCommand({ type: 'wire', from: 1.5, fromPort: 'a', to: 2, toPort: 'b' })).toBeNull();
    expect(parseCommand({ type: 'unwire', id: 'x' })).toBeNull();
    expect(parseCommand({ type: 'set', id: 1, setting: 'fit', value: Infinity })).toBeNull();
    expect(parseCommand({ type: 'set', id: 1, setting: 'fit', value: 0.5, extra: 1 })).toEqual({ type: 'set', id: 1, setting: 'fit', value: 0.5 });
  });
});

describe('rows', () => {
  const bad = (row: PartRow) => () => checkRow(row);
  const out = (name: string) => ({ name, dir: 'out' as const, carries: 'change' as const });
  const inn = { name: 'in', dir: 'in' as const, carries: 'change' as const, queue: 1 };
  const grid = { name: 'g', min: 0, max: 1, step: 0.25, value: 0.5 };

  test('a row that can be played passes, and one that cannot says why', () => {
    expect(bad(bench())).not.toThrow();
    expect(bad(partRow({ kind: 'x', role: 'worker', ports: [inn, inn, out('done')] }))).toThrow('part x: two ports named in');
    expect(bad(partRow({ kind: 'x', role: 'worker', ports: [inn] }))).toThrow('has a done port');
    expect(bad(partRow({ kind: 'x', role: 'gate', ports: [inn, out('done'), out('failed')] }))).toThrow('done, failed and gave up');
    expect(bad(partRow({ kind: 'x', role: 'gate', ports: [inn, out('done'), out('failed'), out('gave up')] }))).not.toThrow();
    expect(bad(partRow({ kind: 'x', role: 'worker', settings: [grid, grid] }))).toThrow('two settings named g');
    expect(bad(partRow({ kind: 'x', role: 'worker', settings: [{ ...grid, value: 0.3 }] }))).toThrow('off its grid');
    expect(bad(partRow({ kind: 'x', role: 'source', scripted: true }))).toThrow('a scripted part has a item setting');
    expect(bad(RULES.parts.get('fixture')!)).not.toThrow();
  });

  test('the rules refuse a row that cannot be played', () => {
    expect(() => makeRules({ parts: [partRow({ kind: 'x', role: 'worker', ports: [inn] })], systems: [], acts: [] })).toThrow('part x');
  });

  test('every catalog row is data: the engine names no part kind', async () => {
    const glob = new Bun.Glob('src/engine/**/*.ts');
    for await (const path of glob.scan('.')) {
      if (path.includes('/parts/') || path.includes('/layouts/')) continue;
      expect(await Bun.file(path).text()).not.toMatch(/kind\s*[!=]==\s*['"`](?!string')|['"`]\s*[!=]==\s*[\w.]*kind\b|case 'fixture'/);
    }
  });
});
