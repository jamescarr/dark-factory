import { describe, expect, test } from 'bun:test';
import { REACH, drawOrder, hookup, keptTarget, partName, reachable, settle, startSpot, unwiredSentence, type PortEnd, type PortRef, type WireInfo } from '../../src/app/wiring';
import { CELL, PART, ROOM, bodyGaps, crowding } from '../../src/app/geometry';
import { partRow, passPorts } from '../../src/engine/part';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const gate = partRow({ kind: 'gate', role: 'gate', ports: passPorts('change', 4, true) });
const bin = partRow({
  kind: 'bin',
  role: 'worker',
  ports: [
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 },
    { name: 'alerts', dir: 'in', carries: 'signal', queue: 1 },
    { name: 'done', dir: 'out', carries: 'ticket' },
  ],
});
const rows = new Map([gate, bin].map(r => [r.kind, r]));
const rowOf = (kind: string) => rows.get(kind);
const parts = [
  { id: 1, kind: 'gate' },
  { id: 2, kind: 'bin' },
  { id: 3, kind: 'gate' },
];
const wire = (id: number, from: number, fromPort: string, to: number, toPort: string): WireInfo => ({ id, from, fromPort, to, toPort, carries: 'change' });
const done: PortEnd = { part: 1, port: 'done', dir: 'out', carries: 'change' };

describe('what a port may join', () => {
  test('an output reaches the inputs of its own type on every part, its own included, and nothing else', () => {
    expect(reachable(parts, rowOf, [], done)).toEqual([
      { part: 1, port: 'in' },
      { part: 3, port: 'in' },
    ]);
  });

  test('an input reaches the outputs of its own type', () => {
    const into: PortEnd = { part: 2, port: 'tickets', dir: 'in', carries: 'ticket' };
    expect(reachable(parts, rowOf, [], into)).toEqual([{ part: 2, port: 'done' }]);
    const signal: PortEnd = { part: 2, port: 'alerts', dir: 'in', carries: 'signal' };
    expect(reachable(parts, rowOf, [], signal)).toEqual([]);
  });

  test('a pair already joined is not offered again, while another wire at the same port is', () => {
    const wires = [wire(1, 1, 'done', 3, 'in')];
    expect(reachable(parts, rowOf, wires, done)).toEqual([{ part: 1, port: 'in' }]);
    expect(reachable(parts, rowOf, wires, { part: 1, port: 'failed', dir: 'out', carries: 'change' })).toEqual([
      { part: 1, port: 'in' },
      { part: 3, port: 'in' },
    ]);
    expect(reachable(parts, rowOf, wires, { part: 3, port: 'in', dir: 'in', carries: 'change' }).some(r => r.part === 1 && r.port === 'done')).toBe(false);
  });

  test('a part is named by its kind and number', () => {
    expect(partName('unit tests', 4)).toBe('unit tests 4');
  });
});

describe("the target a port's list stands on when the inspector is built again", () => {
  const ref = (part: number, port = 'in'): PortRef => ({ part, port });
  const before = [ref(1), ref(3), ref(4), ref(5)];

  test('is the target the player chose, by its part and port, wherever it stands in the list now', () => {
    expect(keptTarget(before, ref(4), before)).toBe(2);
    expect(keptTarget([ref(3), ref(4), ref(5)], ref(4), before)).toBe(1);
    expect(keptTarget([ref(1), ref(2), ref(3), ref(4), ref(5)], ref(4), before)).toBe(3);
  });

  test('moves on to the next target still open once the chosen one is gone, and wraps from the last', () => {
    expect(keptTarget([ref(1), ref(3), ref(5)], ref(4), before)).toBe(2);
    expect(keptTarget([ref(1), ref(3)], ref(4), before)).toBe(0);
    expect(keptTarget([ref(1), ref(3), ref(4)], ref(5), before)).toBe(0);
    expect(keptTarget([ref(9)], ref(4), before)).toBe(0);
  });

  test('after the third target of a real list is wired, the list stands on the one that came after it', () => {
    const four = [...parts, { id: 4, kind: 'gate' }, { id: 5, kind: 'gate' }];
    const listed = reachable(four, rowOf, [], done);
    expect(listed).toEqual([ref(1), ref(3), ref(4), ref(5)]);
    const third = listed[2]!;
    const after = reachable(four, rowOf, [wire(1, 1, 'done', third.part, third.port)], done);
    expect(after[keptTarget(after, third, listed)]).toEqual(ref(5));
  });
});

describe('the order wires are drawn in', () => {
  const wires = [1, 2, 3].map(id => ({ id }));

  test('is the order they were made in, with the selected wire last, on top', () => {
    expect([...drawOrder(wires, 2)].map(w => w.id)).toEqual([1, 3, 2]);
    expect([...drawOrder(wires, null)].map(w => w.id)).toEqual([1, 2, 3]);
    expect([...drawOrder(wires, 9)].map(w => w.id)).toEqual([1, 2, 3]);
  });
});

test('a wire taken away is named by its two ends', () => {
  const names = new Map([
    [4, partName('review', 4)],
    [5, partName('merge', 5)],
  ]);
  expect(unwiredSentence(wire(7, 4, 'done', 5, 'in'), part => names.get(part)!)).toBe('Unwired review 4 done from merge 5 in.');
});

describe('where a part being placed wires itself', () => {
  const worker = partRow({
    kind: 'worker',
    role: 'worker',
    ports: [
      { name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 },
      { name: 'done', dir: 'out', carries: 'change' },
      { name: 'gave up', dir: 'out', carries: 'change' },
    ],
  });
  const ship = partRow({ kind: 'ship', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'change', queue: 2 }, { name: 'done', dir: 'out', carries: 'release' }] });
  const live = partRow({ kind: 'live', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'release', queue: 2 }] });
  const both = partRow({ kind: 'both', role: 'gate', ports: [{ name: 'a', dir: 'in', carries: 'release', queue: 2 }, { name: 'b', dir: 'in', carries: 'release', queue: 2 }] });
  const coder = partRow({
    kind: 'coder',
    role: 'worker',
    ports: [
      { name: 'rework', dir: 'in', carries: 'change', queue: 2 },
      { name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 },
      { name: 'done', dir: 'out', carries: 'change' },
    ],
  });
  const all = new Map([worker, ship, live, both, coder, gate].map(r => [r.kind, r]));
  const rows = (kind: string) => all.get(kind);
  const at = (kind: string, id: number, x: number, y = 0) => ({ id, kind, x, y });
  const apart = PART.w + 2 * CELL;

  test('a part beside another in its row takes the left tile main outcome into its input, and not a later outcome', () => {
    expect(hookup('ship', { x: apart, y: 0 }, [at('worker', 1, 0)], rows, [])).toEqual([{ part: 1, port: 'done', ghostPort: 'in', ghostDir: 'in' }]);
    expect(hookup('ship', { x: 0, y: 0 }, [at('live', 2, apart)], rows, [])).toEqual([{ part: 2, port: 'in', ghostPort: 'done', ghostDir: 'out' }]);
  });

  test('the wire never runs from the right tile into the left', () => {
    expect(hookup('ship', { x: 0, y: 0 }, [at('worker', 1, apart)], rows, [])).toEqual([]);
    expect(hookup('live', { x: 0, y: 0 }, [at('ship', 1, apart)], rows, [])).toEqual([]);
    expect(hookup('worker', { x: 0, y: 0 }, [at('ship', 2, apart)], rows, [])).toEqual([{ part: 2, port: 'in', ghostPort: 'done', ghostDir: 'out' }]);
  });

  test('a tile above or below never counts, nor one whose top is half a tile away, nor one past the reach along the row', () => {
    expect(hookup('ship', { x: 0, y: PART.h + ROOM.stacked }, [at('worker', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('ship', { x: 0, y: -PART.h - ROOM.stacked }, [at('worker', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('ship', { x: apart, y: PART.h / 2 }, [at('worker', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('ship', { x: apart, y: PART.h / 2 - 1 }, [at('worker', 1, 0)], rows, []).map(l => l.part)).toEqual([1]);
    expect(hookup('ship', { x: PART.w + REACH.side, y: 0 }, [at('worker', 1, 0)], rows, []).map(l => l.part)).toEqual([1]);
    expect(hookup('ship', { x: PART.w + REACH.side + CELL, y: 0 }, [at('worker', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('live', { x: apart, y: 0 }, [at('worker', 1, 0)], rows, [])).toEqual([]);
  });

  test('an input that takes work back to its own part is never wired by placing, while a lone input of the same type is', () => {
    expect(hookup('coder', { x: apart, y: 0 }, [at('gate', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('gate', { x: 0, y: 0 }, [at('coder', 1, apart)], rows, [])).toEqual([]);
    expect(hookup('coder', { x: apart, y: 0 }, [at('coder', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('gate', { x: apart, y: 0 }, [at('coder', 1, 0)], rows, [])).toEqual([{ part: 1, port: 'done', ghostPort: 'in', ghostDir: 'in' }]);
    expect(hookup('coder', { x: 0, y: 0 }, [at('gate', 1, apart)], rows, [])).toEqual([{ part: 1, port: 'in', ghostPort: 'done', ghostDir: 'out' }]);
  });

  test('a part between two tiles in a row draws both wires, the left tile into it and it into the right tile', () => {
    const row = [at('worker', 1, 0), at('live', 2, 2 * apart)];
    expect(hookup('ship', { x: apart, y: 0 }, row, rows, [])).toEqual([
      { part: 1, port: 'done', ghostPort: 'in', ghostDir: 'in' },
      { part: 2, port: 'in', ghostPort: 'done', ghostDir: 'out' },
    ]);
  });

  test('a part that drops what reaches it is never wired to by itself, whichever of the two is placed', () => {
    const bin = partRow({ kind: 'bin', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'change', queue: 2 }], drops: true });
    const withBin = (kind: string) => (kind === 'bin' ? bin : all.get(kind));
    expect(hookup('bin', { x: apart, y: 0 }, [at('worker', 1, 0)], withBin, [])).toEqual([]);
    expect(hookup('worker', { x: 0, y: 0 }, [at('bin', 2, apart)], withBin, [])).toEqual([]);
    expect(hookup('ship', { x: apart, y: 0 }, [at('worker', 1, 0)], withBin, [])).not.toEqual([]);
  });

  test('two pairs of ports that fit make no wire, and a part under the ghost is not wired to', () => {
    expect(hookup('both', { x: apart, y: 0 }, [at('ship', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('live', { x: PART.w - CELL, y: 0 }, [at('ship', 1, 0)], rows, [])).toEqual([]);
    expect(hookup('live', { x: PART.w, y: 0 }, [at('ship', 1, 0)], rows, []).map(l => l.part)).toEqual([1]);
  });

  test('a port with a wire on it is not free', () => {
    const parts = [at('ship', 1, 0), at('live', 3, 2000)];
    const taken = [{ id: 1, from: 1, fromPort: 'done', to: 3, toPort: 'in', carries: 'release' as const }];
    expect(hookup('live', { x: apart, y: 0 }, parts, rows, taken)).toEqual([]);
    expect(hookup('live', { x: apart, y: 0 }, parts, rows, [])).toEqual([{ part: 1, port: 'done', ghostPort: 'in', ghostDir: 'in' }]);
  });

  test('of two tiles that fit on one side, the nearer wins, and the earlier placed on a tie', () => {
    expect(hookup('live', { x: apart, y: 0 }, [at('ship', 1, 0), at('ship', 2, CELL)], rows, []).map(l => l.part)).toEqual([2]);
    expect(hookup('live', { x: apart, y: 0 }, [at('ship', 1, 0), at('ship', 2, 0)], rows, []).map(l => l.part)).toEqual([1]);
  });

  test('a signal port is never joined, even as the only pair that fits, so placing never holds or triggers a part', () => {
    const watch = partRow({ kind: 'watch', role: 'sensor', ports: [{ name: 'alert', dir: 'out', carries: 'signal' }] });
    const held = partRow({
      kind: 'held',
      role: 'worker',
      ports: [
        { name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 },
        { name: 'hold', dir: 'in', carries: 'signal', queue: 1 },
        { name: 'done', dir: 'out', carries: 'change' },
      ],
    });
    const signals = new Map([watch, held].map(r => [r.kind, r]));
    const rowOfSignals = (kind: string) => signals.get(kind);
    expect(hookup('watch', { x: apart, y: 0 }, [at('held', 1, 0)], rowOfSignals, [])).toEqual([]);
    expect(hookup('held', { x: 0, y: 0 }, [at('watch', 1, apart)], rowOfSignals, [])).toEqual([]);
  });
});

describe('placing the catalog parts wires them the way work flows', () => {
  const rowOf = (kind: string) => RULES.parts.get(kind);
  const beside = PART.w + ROOM.side;

  /** Places a part as the board does: one place input, then one wire input for each wire its ghost shows. The wire inputs recorded. */
  function place(run: Run, kind: string, x: number, y = 0): Command[] {
    const links = hookup(kind, { x, y }, [...run.world.parts.values()], rowOf, [...run.world.wires.values()]);
    expect(run.submit({ type: 'place', kind, x, y })).toBe(true);
    const id = run.world.nextPartId - 1;
    const from = run.inputs.length;
    for (const link of links) {
      const [a, b] = link.ghostDir === 'out' ? [{ part: id, port: link.ghostPort }, link] : [link, { part: id, port: link.ghostPort }];
      expect(run.submit({ type: 'wire', from: a.part, fromPort: a.port, to: b.part, toPort: b.port })).toBe(true);
    }
    return run.inputs.slice(from).map(i => i.command);
  }

  test('deploy under a worker draws no wire; review, then merge, to its right each take the wire from the tile on their left', () => {
    const run = openRun(new Run(RULES, 1));
    expect(place(run, 'worker cheap', 0)).toEqual([]);
    expect(place(run, 'deploy', 0, PART.h + ROOM.stacked)).toEqual([]);
    expect(place(run, 'review', beside)).toEqual([{ type: 'wire', from: 1, fromPort: 'done', to: 3, toPort: 'in' }]);
    expect(place(run, 'merge', 2 * beside)).toEqual([{ type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' }]);
  });

  test('review beside a worker whose done is wired already sends nothing into its rework, and a second worker beside the first draws no wire', () => {
    const run = openRun(new Run(RULES, 1));
    place(run, 'worker cheap', 0);
    place(run, 'merge', 0, PART.h + ROOM.stacked);
    expect(run.submit({ type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' })).toBe(true);
    expect(place(run, 'review', beside)).toEqual([]);
    const pair = openRun(new Run(RULES, 1));
    place(pair, 'worker cheap', 0);
    expect(place(pair, 'worker cheap', beside)).toEqual([]);
  });

  test('unit tests placed between a worker and a merge one tile and two gaps apart draw both wires', () => {
    const run = openRun(new Run(RULES, 1));
    place(run, 'worker cheap', 0);
    place(run, 'merge', 2 * beside);
    expect(place(run, 'unit tests', beside)).toEqual([
      { type: 'wire', from: 1, fromPort: 'done', to: 3, toPort: 'in' },
      { type: 'wire', from: 3, fromPort: 'done', to: 2, toPort: 'in' },
    ]);
  });

  test('a wire from review failed to a worker rework is still the player to draw, and the run takes it', () => {
    const run = openRun(new Run(RULES, 1));
    place(run, 'worker cheap', 0);
    place(run, 'review', beside);
    const failed: PortEnd = { part: 2, port: 'failed', dir: 'out', carries: 'change' };
    expect(reachable(run.world.parts.values(), rowOf, run.world.wires.values(), failed)).toContainEqual({ part: 1, port: 'rework' });
    expect(run.submit({ type: 'wire', from: 2, fromPort: 'failed', to: 1, toPort: 'rework' })).toBe(true);
  });
});

describe('where a part that wires itself settles', () => {
  const worker = partRow({ kind: 'worker', role: 'worker', ports: [{ name: 'tickets', dir: 'in', carries: 'ticket', queue: 2 }, { name: 'done', dir: 'out', carries: 'change' }] });
  const ship = partRow({ kind: 'ship', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'change', queue: 2 }, { name: 'done', dir: 'out', carries: 'release' }] });
  const live = partRow({ kind: 'live', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'ticket', queue: 2 }] });
  const sink = partRow({ kind: 'sink', role: 'gate', ports: [{ name: 'in', dir: 'in', carries: 'release', queue: 2 }] });
  const all = new Map([worker, ship, live, sink].map(r => [r.kind, r]));
  const rows = (kind: string) => all.get(kind);
  const placed = [{ id: 1, kind: 'worker', x: 0, y: 0 }];
  const anywhere = () => true;

  test('beside its neighbour and too near, touching it or not, it moves along the row to the right until the two keep their room', () => {
    for (const pointed of [{ x: PART.w + CELL, y: 0 }, { x: PART.w, y: 0 }, { x: PART.w, y: CELL }]) {
      const at = settle('ship', pointed, placed, rows, [], anywhere);
      expect(at).toEqual({ x: PART.w + REACH.side, y: pointed.y });
      expect(at.x - PART.w).toBeGreaterThanOrEqual(ROOM.side);
      expect(hookup('ship', at, placed, rows, []).map(l => l.part)).toEqual([1]);
    }
  });

  test('under its neighbour and too near, it wires to nothing and stays where it is put', () => {
    expect(settle('ship', { x: 0, y: PART.h + CELL }, placed, rows, [], anywhere)).toEqual({ x: 0, y: PART.h + CELL });
  });

  test('a part that already has its room, one that wires to nothing, and one placed past the reach stay where they are put', () => {
    for (const at of [{ x: PART.w + REACH.side, y: 0 }, { x: PART.w + 400, y: 0 }]) expect(settle('ship', at, placed, rows, [], anywhere)).toEqual(at);
    expect(settle('live', { x: PART.w + CELL, y: 0 }, placed, rows, [], anywhere)).toEqual({ x: PART.w + CELL, y: 0 });
  });

  test('pointed a cell off the middle of two tiles, it settles between them and draws both wires', () => {
    const row = [...placed, { id: 2, kind: 'sink', x: 2 * (PART.w + ROOM.side), y: 0 }];
    const at = settle('ship', { x: PART.w + ROOM.side + CELL, y: 0 }, row, rows, [], anywhere);
    expect(at).toEqual({ x: PART.w + ROOM.side, y: 0 });
    expect(hookup('ship', at, row, rows, []).map(l => l.part)).toEqual([1, 2]);
  });

  test('a spot that may not be taken is passed over for the next nearest in the row, and with none open the part stays', () => {
    const blocked = (spot: { x: number; y: number }) => !(spot.x === PART.w + REACH.side && spot.y === 0);
    expect(settle('ship', { x: PART.w + CELL, y: 0 }, placed, rows, [], blocked)).toEqual({ x: PART.w + REACH.side, y: CELL });
    const noRow = (spot: { x: number; y: number }) => spot.x - PART.w < ROOM.side;
    expect(settle('ship', { x: PART.w + CELL, y: 0 }, placed, rows, [], noRow)).toEqual({ x: PART.w + CELL, y: 0 });
  });

  test('it settles on a spot that keeps the room from every tile, not only the one it wires to', () => {
    const parts = [...placed, { id: 2, kind: 'live', x: PART.w + REACH.side, y: -PART.h - 2 * CELL }];
    const roomy = (spot: { x: number; y: number }) => crowding(parts, spot) === null;
    const at = settle('ship', { x: PART.w + CELL, y: 0 }, parts, rows, [], roomy);
    expect(at).toEqual({ x: PART.w + REACH.side, y: CELL });
    expect(crowding(parts, at)).toBeNull();
    expect(hookup('ship', at, parts, rows, []).map(l => l.part)).toEqual([1]);
  });
});

describe('where a part picked up with the keyboard starts', () => {
  const anywhere = () => 0;
  const stacked = Math.ceil(ROOM.stacked / CELL) * CELL;

  test('on an empty board it starts at the middle of the view', () => {
    expect(startSpot({ x: 0, y: 0 }, [], anywhere)).toEqual({ x: 0, y: 0 });
  });

  test('over a tile it starts at the nearest spot that keeps its room from every tile, below before above', () => {
    const placed = [{ x: 0, y: 0 }];
    const at = startSpot({ x: 0, y: 0 }, placed, anywhere)!;
    expect(at).toEqual({ x: 0, y: PART.h + stacked });
    const crowded = [...placed, at];
    const next = startSpot({ x: 0, y: 0 }, crowded, anywhere)!;
    for (const part of crowded) {
      const gap = bodyGaps(next, part);
      expect(gap.x >= ROOM.side || gap.y >= ROOM.stacked).toBe(true);
    }
  });

  test('a spot the view need not move for comes before a nearer one, and of spots it must move for, the nearest', () => {
    const pan = (spot: { x: number; y: number }) => Math.max(0, spot.y) + Math.max(0, -spot.x);
    expect(startSpot({ x: 0, y: 0 }, [{ x: 0, y: 0 }], pan)).toEqual({ x: 0, y: -PART.h - stacked });
    const always = (spot: { x: number; y: number }) => (spot.y > 0 ? 500 : 50);
    expect(startSpot({ x: 0, y: 0 }, [{ x: 0, y: 0 }, { x: 0, y: -PART.h - stacked }], always)).toEqual({ x: 0, y: PART.h + stacked });
  });
});
