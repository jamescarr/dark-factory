import { describe, expect, test } from 'bun:test';
import { CELL, PART, freeSpot, partAt, reveal, snap, type Inset } from '../../src/app/geometry';
import { onGrid } from '../../src/app/setting';

const NO_COVER: Inset = { left: 0, top: 0, right: 0, bottom: 0 };
const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.abs(a.x - b.x) < PART.w && Math.abs(a.y - b.y) < PART.h;

describe('placing', () => {
  test('parts placed one after another at the same spot never overlap, however many', () => {
    const placed: { x: number; y: number }[] = [];
    for (let i = 0; i < 40; i++) {
      const spot = freeSpot(placed, { x: 300, y: 200 });
      expect(placed.some(p => overlap(p, spot))).toBe(false);
      expect(Math.abs(spot.x % CELL)).toBe(0);
      expect(Math.abs(spot.y % CELL)).toBe(0);
      placed.push(spot);
    }
  });

  test('a snapped position is never negative zero', () => {
    expect(Object.is(snap(-3), 0)).toBe(true);
    expect(snap(40)).toBe(48);
  });

  test('the part drawn last is the one under a shared point', () => {
    const parts = [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 24, y: 24 },
    ];
    expect(partAt(parts, { x: 30, y: 30 })).toBe(2);
    expect(partAt(parts, { x: 5, y: 5 })).toBe(1);
    expect(partAt(parts, { x: PART.w + 30, y: 5 })).toBeNull();
  });
});

describe('revealing', () => {
  const view = { x: 0, y: 0, k: 1 };
  const rect = { x: 0, y: 0, w: PART.w, h: PART.h };

  test('a part already in sight leaves the view alone', () => {
    expect(reveal(view, { ...rect, x: 100, y: 100 }, 800, 600, NO_COVER, 24)).toEqual(view);
  });

  test('a part off to the right pans the least that clears the margin', () => {
    const moved = reveal(view, { ...rect, x: 1000, y: 100 }, 800, 600, NO_COVER, 24);
    expect(moved.x).toBe(1000 + PART.w - (800 - 24));
    expect(moved.y).toBe(0);
  });

  test('a part under a panel is brought clear of it', () => {
    const moved = reveal(view, { ...rect, x: 600, y: 100 }, 800, 600, { ...NO_COVER, right: 250 }, 24);
    expect(moved.x + (800 - 250 - 24)).toBe(600 + PART.w);
  });

  test('a part larger than what is visible lines up with the near edge', () => {
    const moved = reveal({ x: 50, y: 0, k: 1 }, rect, 100, 600, NO_COVER, 24);
    expect(moved.x).toBe(0 - 24);
  });
});

describe('settings on a grid', () => {
  const setting = { name: 'quality', min: 0, max: 1, step: 0.05, value: 1 };

  test('a typed value lands on the grid without float residue and inside the range', () => {
    expect(onGrid(setting, 0.31)).toBe(0.3);
    expect(onGrid(setting, 0.15)).toBe(0.15);
    expect(onGrid(setting, 7)).toBe(1);
    expect(onGrid(setting, -2)).toBe(0);
  });
});
