import { describe, expect, test } from 'bun:test';
import { CELL, PART, PORT_NAME, TEXT, WIRE, bodyGap, distanceToPath, nameSpots, nearestPath, nearestPort, portPoints, route, type Point, type Rect } from '../../src/app/geometry';
import { drawOrder, fullWires } from '../../src/app/wiring';
import { RULES } from '../../src/engine/catalog';
import { passPorts } from '../../src/engine/part';
import type { LineReading } from '../../src/engine/readings';
import { PARTS } from '../../src/engine/parts';

const body = (x: number, y: number): Rect => ({ x, y, w: PART.w, h: PART.h });

/** True when an axis-aligned segment passes through the inside of a rectangle. */
function crosses(a: Point, b: Point, r: Rect): boolean {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  return x0 < r.x + r.w && x1 > r.x && y0 < r.y + r.h && y1 > r.y;
}

function hits(path: readonly Point[], bodies: readonly Rect[]): Rect[] {
  return bodies.filter(r => path.some((p, i) => i > 0 && crosses(path[i - 1]!, p, r)));
}

describe('ports on a body', () => {
  const ports = passPorts('change', 4, true);
  const points = portPoints({ x: 100, y: 200 }, ports);

  test('inputs sit on the left edge and outputs on the right, in row order', () => {
    expect(points.map(p => [p.name, p.dir, p.x])).toEqual([
      ['in', 'in', 100],
      ['done', 'out', 100 + PART.w],
      ['failed', 'out', 100 + PART.w],
      ['gave up', 'out', 100 + PART.w],
    ]);
  });

  test('each side is spread evenly down the body', () => {
    const outs = points.filter(p => p.dir === 'out').map(p => p.y);
    expect(outs).toEqual([200 + PART.h / 4, 200 + PART.h / 2, 200 + (3 * PART.h) / 4]);
    expect(points[0]!.y).toBe(200 + PART.h / 2);
  });

  test('the nearest port within reach is the one picked, and none past the radius', () => {
    const near = nearestPort(points, { x: 100 + PART.w + 3, y: 200 + PART.h / 2 + 2 }, 12);
    expect(near?.name).toBe('failed');
    expect(nearestPort(points, { x: 500, y: 500 }, 12)).toBeNull();
  });
});

describe('port names', () => {
  test('on a side with room each sits over its own port, inputs to the left of the body and outputs to the right', () => {
    const ports = passPorts('change', 4, true);
    const at = { x: 100, y: 200 };
    const points = portPoints(at, ports);
    const names = nameSpots(at, ports);
    names.forEach((n, i) => {
      expect(n.name).toBe(points[i]!.name);
      expect(n.y).toBe(points[i]!.y - PORT_NAME.lift);
      expect(n.dir === 'in' ? n.x < at.x : n.x > at.x + PART.w).toBe(true);
    });
  });

  test('on the most crowded side of any part no two touch, and they keep the order of their ports', () => {
    for (const row of PARTS) {
      for (const dir of ['in', 'out'] as const) {
        const ys = nameSpots({ x: 0, y: 0 }, row.ports)
          .filter(n => n.dir === dir)
          .map(n => n.y);
        for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThan(TEXT.world);
      }
    }
  });
});

describe('a wire forward', () => {
  test('across at one height is a straight line, and otherwise one elbow halfway', () => {
    expect(route({ x: 0, y: 10 }, { x: 200, y: 10 }, [])).toEqual([{ x: 0, y: 10 }, { x: 200, y: 10 }]);
    expect(route({ x: 0, y: 10 }, { x: 200, y: 50 }, [])).toEqual([
      { x: 0, y: 10 },
      { x: 100, y: 10 },
      { x: 100, y: 50 },
      { x: 200, y: 50 },
    ]);
  });
});

/** True when every leg of the path runs along an axis: a wire turns only square corners. */
function square(path: readonly Point[]): boolean {
  return path.every((p, i) => i === 0 || p.x === path[i - 1]!.x || p.y === path[i - 1]!.y);
}

describe('a wire forward round tiles', () => {
  test('a tile in the way of a straight wire sends it round, with square corners, clear of the tile', () => {
    const tile = body(250, 0);
    const path = route({ x: 0, y: PART.h / 2 }, { x: 600, y: PART.h / 2 }, [tile]);
    expect(square(path)).toBe(true);
    expect(hits(path, [tile])).toEqual([]);
    expect(path[0]).toEqual({ x: 0, y: PART.h / 2 });
    expect(path.at(-1)).toEqual({ x: 600, y: PART.h / 2 });
    expect(path.at(-2)!.y).toBe(PART.h / 2);
  });

  test('an elbow that would cut a tile moves to the clear spot nearest halfway', () => {
    const tile = body(250, 0);
    const path = route({ x: 0, y: PART.h / 2 }, { x: 600, y: 200 }, [tile]);
    expect(hits(path, [tile])).toEqual([]);
    expect(path.map(p => p.x)).toEqual([0, tile.x - WIRE.clear, tile.x - WIRE.clear, 600]);
  });

  test('the two parts a wire joins never send it round', () => {
    const from = { x: PART.w, y: PART.h / 2 };
    const to = { x: 600, y: 200 };
    const joined = [body(0, 0), body(600, 200 - PART.h / 2)];
    expect(route(from, to, joined)).toEqual(route(from, to, []));
  });
});

describe('a wire that loops back', () => {
  const from = { x: 400, y: 100 };
  const to = { x: 0, y: 100 };

  test('leaves its output to the right and enters its input from the left', () => {
    const path = route(from, to, []);
    expect(path[0]).toEqual(from);
    expect(path[1]!.x).toBe(from.x + WIRE.stub);
    expect(path.at(-2)!.x).toBe(to.x - WIRE.stub);
    expect(path.at(-1)).toEqual(to);
  });

  test('goes round every part between its ends, however they are stacked', () => {
    const bodies = [body(-192, 64), body(208, 64), body(0, 64), body(0, -64), body(0, 192), body(208, -200)];
    const path = route({ x: 400, y: 100 }, { x: 0, y: 100 }, bodies);
    // The two parts the wire joins hold its end points on their own edges; it must clear the rest.
    expect(hits(path, bodies.filter(b => b.x === 0))).toEqual([]);
  });

  test('keeps clear of a part in the way, above or below, whichever is nearer', () => {
    const middle = body(100, 80);
    const path = route({ x: 400, y: 100 }, { x: 0, y: 100 }, [middle]);
    expect(hits(path, [middle])).toEqual([]);
    const lane = path.find((p, i) => i > 0 && p.y === path[i - 1]!.y && p.x !== path[i - 1]!.x && p.y !== 100)!;
    const clear = lane.y <= middle.y - WIRE.clear || lane.y >= middle.y + middle.h + WIRE.clear;
    expect(clear).toBe(true);
  });

  test('a wire from a part to itself goes round its body', () => {
    const self = body(0, 0);
    const path = route({ x: PART.w, y: PART.h / 2 }, { x: 0, y: PART.h / 2 }, [self]);
    expect(hits(path, [self])).toEqual([]);
    expect(path.length).toBeGreaterThan(2);
  });

  test('equal lanes go to the lower one', () => {
    const path = route({ x: 300, y: 100 }, { x: 100, y: 100 }, []);
    const lanes = new Set(path.map(p => p.y));
    expect(lanes).toEqual(new Set([100]));
    const around = route({ x: 300, y: 100 }, { x: 100, y: 100 }, [body(120, 64)]);
    const lane = around.find(p => p.y !== 100)!;
    expect(lane.y).toBe(64 + PART.h + WIRE.clear);
  });
});

describe('a wire among tiles', () => {
  test('never runs through a tile, wherever tiles a cell apart sit and whichever two it joins', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    for (let layout = 0; layout < 200; layout++) {
      const placed: Rect[] = [];
      while (placed.length < 8) {
        const b = body(Math.floor(next() * 40) * CELL, Math.floor(next() * 30) * CELL);
        if (placed.every(o => bodyGap(b, o) >= CELL)) placed.push(b);
      }
      const [a, z] = [placed[0]!, placed[1]!];
      const from = { x: a.x + PART.w, y: a.y + (PART.h * (1 + Math.floor(next() * 3))) / 4 };
      const to = { x: z.x, y: z.y + (PART.h * (1 + Math.floor(next() * 3))) / 4 };
      expect(hits(route(from, to, placed), placed)).toEqual([]);
    }
  });

  test('leaves an output that a tile touches along the edge of that tile, not through it', () => {
    const a = body(0, 0);
    const touching = body(PART.w, 0);
    const z = body(800, 0);
    const path = route({ x: PART.w, y: PART.h / 2 }, { x: 800, y: PART.h / 2 }, [a, touching, z]);
    expect(hits(path, [a, touching, z])).toEqual([]);
    expect(path[0]).toEqual({ x: PART.w, y: PART.h / 2 });
    expect(path.at(-1)).toEqual({ x: 800, y: PART.h / 2 });
  });
});

describe('picking a wire', () => {
  test('the distance to a path is the distance to its nearest segment', () => {
    const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(distanceToPath(path, { x: 50, y: 7 })).toBe(7);
    expect(distanceToPath(path, { x: 104, y: 50 })).toBe(4);
    expect(distanceToPath(path, { x: -3, y: 4 })).toBe(5);
  });

  /** Two wires drawn in this order, 8 px apart, each with its path. */
  const pair = [
    { id: 1, path: [{ x: 0, y: 0 }, { x: 200, y: 0 }] },
    { id: 2, path: [{ x: 0, y: 8 }, { x: 200, y: 8 }] },
  ];
  const pick = (wires: Iterable<{ id: number; path: Point[] }>, p: Point) => nearestPath(wires, w => w.path, p, 6)?.id ?? null;

  test('of two wires 8 px apart, a click on or beside each picks that one, and one past reach picks none', () => {
    expect([0, 3, -5].map(y => pick(pair, { x: 100, y }))).toEqual([1, 1, 1]);
    expect([8, 5, 13].map(y => pick(pair, { x: 100, y }))).toEqual([2, 2, 2]);
    expect([-7, 15].map(y => pick(pair, { x: 100, y }))).toEqual([null, null]);
  });

  test('a click as near to both goes to the wire drawn on top: the last made, or the selected one', () => {
    expect(pick(pair, { x: 100, y: 4 })).toBe(2);
    expect(pick(drawOrder(pair, 1), { x: 100, y: 4 })).toBe(1);
    expect(pick(drawOrder(pair, 2), { x: 100, y: 4 })).toBe(2);
  });

  test('two wires routed into one input: each is picked on its own leg, and the shared leg goes to the one on top', () => {
    const row = (kind: string) => RULES.parts.get(kind)!;
    const review = { x: -96, y: 0 };
    const merge = { x: 192, y: 0 };
    const bodies = [review, merge].map(at => body(at.x, at.y));
    const port = (at: Point, kind: string, name: string, dir: 'in' | 'out') => portPoints(at, row(kind).ports).find(p => p.name === name && p.dir === dir)!;
    const into = port(merge, 'merge', 'in', 'in');
    const wires = [
      { id: 3, path: route(port(review, 'review', 'done', 'out'), into, bodies) },
      { id: 4, path: route(port(review, 'review', 'gave up', 'out'), into, bodies) },
    ];
    // done leaves at y 18 and gave up at y 54; both turn at x 144 and run along y 24 into merge's input.
    expect(pick(wires, { x: 120, y: 18 })).toBe(3);
    expect(pick(wires, { x: 120, y: 21 })).toBe(3);
    expect(pick(wires, { x: 120, y: 54 })).toBe(4);
    expect(pick(wires, { x: 168, y: 24 })).toBe(4);
    expect(pick(drawOrder(wires, 3), { x: 168, y: 24 })).toBe(3);
    expect(pick(drawOrder(wires, 4), { x: 120, y: 18 })).toBe(3);
  });
});

describe('a wire into a full queue', () => {
  const queued = (part: number, port: string, count: number, size: number): LineReading => ({ part, port, place: 'queued', count, size, items: [] });
  const wire = (id: number, to: number, carries: 'change' | 'signal' = 'change') => ({ id, to, toPort: 'in', carries });

  test('is a work wire whose target queue holds all it can', () => {
    const lines = [queued(2, 'in', 3, 3), queued(3, 'in', 2, 3), queued(4, 'in', 3, 3)];
    expect([...fullWires(lines, [wire(1, 2), wire(2, 3), wire(3, 5)])]).toEqual([1]);
  });

  test('is never a signal wire, and a line that is not a queue makes no wire full', () => {
    const lines: LineReading[] = [queued(2, 'in', 3, 3), { part: 4, port: '', place: 'in work', count: 1, size: 1, items: [] }];
    expect([...fullWires(lines, [wire(1, 2, 'signal'), wire(2, 4)])]).toEqual([]);
  });
});
