import { describe, expect, test } from 'bun:test';
import { PART, type Rect } from '../../src/app/geometry';
import { ITEM, describeItem, layItems, leadOf, type PlacedPort, type Spot } from '../../src/app/items';
import { barWords, piecesOf, planBars, planOf } from '../../src/app/plans';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { plansOf } from '../../src/engine/plan';
import { itemReadings, lineReadings, type LineReading, type PlanMark } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';

/** The `planned` layout, with `extra` after it: part 6 is the join, 3 to 5 the workers. */
function opened(extra: readonly Command[] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of [...LAYOUTS.find(l => l.name === 'planned')!.inputs, ...extra]) expect(run.submit(command)).toBe(true);
  return run;
}

/** Steps `run` until `done` says so, for at most `days`; the run is returned where it stopped. */
function until(run: Run, days: number, done: (lines: LineReading[]) => boolean): LineReading[] {
  for (let minute = 0; minute < days * 1440; minute++) {
    run.step();
    const lines = lineReadings(run.world, 8);
    if (done(lines)) return lines;
  }
  throw new Error('never happened');
}

const joining = (lines: readonly LineReading[]) => lines.filter(l => l.place === 'joining');

describe('the pieces of a plan on the floor', () => {
  // The first worker runs at high effort, so its piece comes in long after the other two.
  const slow: Command[] = [{ type: 'set', id: 3, setting: 'effort', value: 2 }];

  test('a plan can be followed from the planner to the join, and the join counts the pieces that have come', () => {
    const run = opened(slow);
    const before = new Set<number>();
    const lines = until(run, 12, all => {
      for (const line of all) if (line.place !== 'joining') for (const item of line.items) if (item.plan) before.add(item.plan.id);
      return joining(all).some(l => l.count === 2);
    });
    const [held] = joining(lines).filter(l => l.count === 2);
    expect(held).toMatchObject({ part: 6, port: '', place: 'joining', count: 2, size: 3 });
    // Every piece it holds carries the plan the planner and the workers handed it, and says how many pieces there are.
    const marks = held!.items.map(i => i.plan!);
    expect(marks.length).toBe(2);
    expect(new Set(marks.map(m => m.id)).size).toBe(1);
    expect(marks.every(m => m.pieces === 3)).toBe(true);
    expect(before.has(marks[0]!.id)).toBe(true);
    // The piece still to come carries the same plan, at the slow worker.
    const rest = lines.flatMap(l => l.items).filter(i => i.plan?.id === marks[0]!.id && !held!.items.some(h => h.id === i.id));
    expect(rest.length).toBe(1);
  });

  test('the join writes nothing once the last piece has come and the plan has gone on', () => {
    const run = opened(slow);
    until(run, 12, all => joining(all).some(l => l.count === 2));
    const after = until(run, 12, all => joining(all).length === 0);
    expect(joining(after)).toEqual([]);
    expect(after.some(l => l.place !== 'joining' && l.items.some(i => i.plan))).toBe(true);
  });

  test('what a player may read of a piece names its plan and never whether the plan is wrong', () => {
    const run = opened(slow);
    const lines = until(run, 12, all => joining(all).length > 0);
    const piece = joining(lines)[0]!.items[0]!;
    expect(Object.keys(piece.plan!).sort()).toEqual(['id', 'pieces', 'stale']);
    const read = itemReadings(run.world, piece.id);
    expect(read.filter(r => r.key === 'plan' || r.key === 'plan pieces' || r.key === 'stale').map(r => [r.key, r.value])).toEqual([
      ['plan', piece.plan!.id],
      ['plan pieces', 3],
    ]);
    for (const hidden of ['flawed', 'misplanned', 'plan error', 'correctness', 'fit']) expect(read.some(r => r.key === hidden)).toBe(false);
    expect(read.find(r => r.key === 'place')!.value).toBe('joining');
  });
});

describe('a plan that has gone stale', () => {
  /** A second fixture whose changes count as merged every 100 minutes: merges that are none of any plan's pieces. */
  const noise: Command[] = [
    { type: 'place', kind: 'fixture', x: 0, y: 480 },
    { type: 'set', id: 10, setting: 'item', value: 1 },
    { type: 'set', id: 10, setting: 'every', value: 100 },
    { type: 'set', id: 10, setting: 'count', value: 10000 },
    { type: 'set', id: 10, setting: 'merged', value: 1 },
  ];
  const slow: Command[] = [{ type: 'set', id: 3, setting: 'effort', value: 2 }];

  /** The pieces on the board that read stale. */
  const stalePieces = (run: Run) =>
    lineReadings(run.world, 8)
      .flatMap(l => l.items)
      .filter(i => i.plan?.stale === true);

  test('with a sensor that reports delivery, every piece of it reads stale', () => {
    const run = opened([...slow, ...noise, { type: 'place', kind: 'metrics', x: 0, y: 640 }]);
    let stale = stalePieces(run);
    for (let minute = 0; minute < 12 * 1440 && stale.length === 0; minute++) {
      run.step();
      stale = stalePieces(run);
    }
    expect(stale.length).toBeGreaterThan(0);
    const plan = stale[0]!.plan!.id;
    expect(plansOf(run.world)!.open.get(plan)!.unrelated).toBeGreaterThan(0);
    // The whole plan is marked, wherever its pieces are.
    const all = lineReadings(run.world, 8).flatMap(l => l.items).filter(i => i.plan?.id === plan);
    expect(all.length).toBeGreaterThan(0);
    expect(all.every(i => i.plan!.stale)).toBe(true);
    expect(itemReadings(run.world, all[0]!.id).find(r => r.key === 'stale')?.value).toBe('yes');
  });

  test('with no such sensor, nothing reads stale though plans have gone stale', () => {
    const run = opened([...slow, ...noise]);
    let gone = false;
    for (let minute = 0; minute < 8 * 1440; minute++) {
      run.step();
      expect(stalePieces(run)).toEqual([]);
      gone ||= [...plansOf(run.world)!.open.values()].some(o => o.unrelated > 0);
    }
    expect(gone).toBe(true);
  });

  test('a plan with nothing else merging is never stale', () => {
    const run = opened([...slow, { type: 'place', kind: 'metrics', x: 0, y: 640 }]);
    for (let minute = 0; minute < 8 * 1440; minute++) {
      run.step();
      expect(stalePieces(run)).toEqual([]);
    }
  });
});

const body: Rect = { x: 100, y: 50, w: PART.w, h: PART.h };
const bodies = new Map([[1, body]]);
const ports: PlacedPort[] = [
  { part: 1, name: 'in', dir: 'in', x: 100, y: 86 },
  { part: 1, name: 'done', dir: 'out', x: 100 + PART.w, y: 86 },
];
const mark = (id: number, stale = false, pieces = 3): PlanMark => ({ id, pieces, stale });
const piece = (id: number, plan?: PlanMark) => ({ id, type: 'change' as const, ...(plan ? { plan } : {}) });
const line = (place: LineReading['place'], port: string, count: number, size: number, items: LineReading['items']): LineReading => ({ part: 1, port, place, count, size, items });

describe('a join on the board', () => {
  test('shows each plan it holds as a group in its strip, with how many of its pieces have come', () => {
    const { spots, labels } = layItems([line('joining', '', 2, 5, [piece(1, mark(9, false, 5)), piece(2, mark(9, false, 5))]), line('joining', '', 1, 3, [piece(3, mark(10))])], bodies, ports);
    expect(spots.map(s => [s.id, s.place, s.y])).toEqual([[1, 'joining', 50 + PART.h - ITEM.strip], [2, 'joining', 50 + PART.h - ITEM.strip], [3, 'joining', 50 + PART.h - ITEM.strip]]);
    expect(labels.map(l => [l.text, l.tone])).toEqual([['2 of 5', 'muted'], ['1 of 3', 'muted']]);
    // The second plan starts right of the first one's count, so no group or count is drawn over another.
    const first = labels[0]!;
    expect(spots[2]!.x).toBeGreaterThan(first.x + first.text.length * ITEM.char);
    expect(spots.every(s => s.x >= body.x && s.x < body.x + PART.w)).toBe(true);
  });

  test('a stale plan is counted in amber with the word', () => {
    const { labels } = layItems([line('joining', '', 2, 3, [piece(1, mark(9, true)), piece(2, mark(9, true))])], bodies, ports);
    expect(labels.map(l => [l.text, l.tone])).toEqual([['2 of 3, stale', 'waiting']]);
  });

  test('pieces in a queue carry their plan on their spots', () => {
    const { spots } = layItems([line('queued', 'in', 2, 4, [piece(1, mark(9)), piece(2)])], bodies, ports);
    expect(spots.map(s => s.plan?.id)).toEqual([9, undefined]);
    expect(spots[0]!.x).toBe(100 - leadOf('in'));
  });
});

const spot = (id: number, x: number, plan: PlanMark | undefined, place: Spot['place'] = 'queued', port = 'in', part = 1): Spot => ({ id, type: 'ticket', place, part, port, x, y: 86, ...(plan ? { plan } : {}) });

describe('the bar over the pieces of a plan', () => {
  test('one bar runs over each unbroken run of one plan in a line, and none over an item of no plan', () => {
    const spots = [spot(1, 80, mark(9)), spot(2, 70, mark(9)), spot(3, 60, undefined), spot(4, 50, mark(9)), spot(5, 40, mark(12, true))];
    const bars = planBars(spots);
    expect(bars.map(b => [b.plan, b.stale])).toEqual([[9, false], [9, false], [12, true]]);
    expect(bars[0]!.x0).toBeLessThan(70);
    expect(bars[0]!.x1).toBeGreaterThan(80);
    expect(bars[0]!.x0).toBeGreaterThan(spots[2]!.x);
    expect(bars.every(b => b.y < 86 - ITEM.size / 2)).toBe(true);
  });

  test('a plan in two lines gets a bar in each, and a join, which writes its own count, none', () => {
    const spots = [spot(1, 80, mark(9), 'queued', 'in', 1), spot(2, 40, mark(9), 'leaving', 'done', 2), spot(3, 20, mark(9), 'joining', '', 3), spot(4, 30, mark(9), 'joining', '', 3)];
    expect(planBars(spots).map(b => b.plan)).toEqual([9, 9]);
  });

  test('says stale over a stale bar, names the plan over a lit one, and writes nothing where the part is in the way', () => {
    const [bar] = planBars([spot(1, 80, mark(9, true))]);
    const [calm] = planBars([spot(1, 80, mark(9))]);
    const [work] = planBars([spot(1, 20, mark(9, true), 'in work', '')]);
    expect(barWords(bar!, false)).toBe('stale');
    expect(barWords(bar!, true)).toBe('plan 9 stale');
    expect(barWords(calm!, false)).toBe('');
    expect(barWords(calm!, true)).toBe('plan 9');
    expect(work!.stale).toBe(true);
    expect(barWords(work!, true)).toBe('');
  });

  test('lights the siblings of the item looked at, wherever they are, and nothing for an item of no plan', () => {
    const spots = [spot(1, 80, mark(9)), spot(2, 40, mark(9), 'leaving', 'done', 2), spot(3, 60, mark(12)), spot(4, 50, undefined)];
    expect(planOf(spots, 2)).toBe(9);
    expect(piecesOf(spots, 9)).toEqual(new Set([1, 2]));
    expect(planOf(spots, 4)).toBeNull();
    expect(planOf(spots, 99)).toBeNull();
  });
});

describe('what a piece says when pointed at', () => {
  const head = [
    { key: 'type', value: 'change' },
    { key: 'number', value: 21 },
    { key: 'place', value: 'joining' },
    { key: 'part', value: 6 },
    { key: 'port', value: '' },
  ];

  test('its plan and its pieces read as one fact, and a stale plan says so', () => {
    const name = (part: number) => `join ${part}`;
    expect(describeItem([...head, { key: 'plan', value: 9 }, { key: 'plan pieces', value: 3 }], name)).toEqual({
      title: 'Change 21',
      where: 'Held at join 6, for the rest of its plan',
      facts: [{ key: 'plan', value: '9, 3 pieces' }],
    });
    expect(describeItem([...head, { key: 'plan', value: 9 }, { key: 'plan pieces', value: 3 }, { key: 'stale', value: 'yes' }], name)!.facts).toEqual([{ key: 'plan', value: '9, 3 pieces, stale' }]);
  });
});
