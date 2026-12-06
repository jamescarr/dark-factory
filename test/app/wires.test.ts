import { describe, expect, test } from 'bun:test';
import { PART, WIRE, distanceToPath, nearestPort, portPoints, route, type Point, type Rect } from '../../src/app/geometry';
import { passPorts } from '../../src/engine/part';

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

/** True when every leg of the path runs along an axis: a belt turns only square corners. */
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

describe('picking a wire', () => {
  test('the distance to a path is the distance to its nearest segment', () => {
    const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(distanceToPath(path, { x: 50, y: 7 })).toBe(7);
    expect(distanceToPath(path, { x: 104, y: 50 })).toBe(4);
    expect(distanceToPath(path, { x: -3, y: 4 })).toBe(5);
  });
});
