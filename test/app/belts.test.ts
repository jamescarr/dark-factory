import { describe, expect, test } from 'bun:test';
import type { LineReading } from '../../src/engine/readings';
import { BELT, advancePhase, beltSpeed, chevrons, offsetPath, stoppedWires } from '../../src/app/belt';

const straight = [{ x: 0, y: 0 }, { x: 200, y: 0 }];
const bent = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];

describe('chevrons', () => {
  test('on a straight belt every one points at the input and sits on the belt, clear of both ends', () => {
    const found = chevrons(straight, 0, 14);
    expect(found.length).toBeGreaterThan(5);
    for (const c of found) {
      expect([c.dx, c.dy]).toEqual([1, 0]);
      expect(c.y).toBe(0);
      expect(c.x).toBeGreaterThanOrEqual(BELT.arm);
      expect(c.x).toBeLessThanOrEqual(200 - 14);
    }
    expect(found.slice(1).map((c, i) => c.x - found[i]!.x)).toEqual(found.slice(1).map(() => BELT.pitch));
  });

  test('sliding the phase moves each one toward the input, and a whole pitch changes nothing', () => {
    const before = chevrons(straight, 1, 14);
    const after = chevrons(straight, 5, 14);
    for (const c of before.filter(c => c.x + 4 <= 200 - 14)) expect(after.map(a => a.x)).toContain(c.x + 4);
    expect(chevrons(straight, 1 + BELT.pitch, 14)).toEqual(before);
    expect(chevrons(straight, 1 - BELT.pitch, 14)).toEqual(before);
  });

  test('round a corner each follows the leg it is on and none sits on the bend', () => {
    for (const phase of [0, 3, 7, 11, 15]) {
      const found = chevrons(bent, phase, 14);
      const along = found.filter(c => c.dy === 0);
      const down = found.filter(c => c.dx === 0);
      expect(along.length + down.length).toBe(found.length);
      expect(along.length).toBeGreaterThan(0);
      expect(down.length).toBeGreaterThan(0);
      for (const c of found) expect(Math.hypot(c.x - 100, c.y - 0)).toBeGreaterThanOrEqual(BELT.arm);
      for (const c of down) expect(c.dy).toBe(1);
    }
  });
});

describe('the rails of a belt', () => {
  test('keep their distance round a square corner', () => {
    expect(offsetPath(bent, 6)).toEqual([{ x: 0, y: -6 }, { x: 106, y: -6 }, { x: 106, y: 100 }]);
    expect(offsetPath(bent, -6)).toEqual([{ x: 0, y: 6 }, { x: 94, y: 6 }, { x: 94, y: 100 }]);
  });

  test('a point in the middle of a straight run changes nothing', () => {
    const through = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 200, y: 0 }];
    expect(offsetPath(through, 6)).toEqual([{ x: 0, y: -6 }, { x: 50, y: -6 }, { x: 200, y: -6 }]);
  });
});

describe('belt pace', () => {
  test('follows the clock, is nil when it does not run, and never passes the cap', () => {
    expect(beltSpeed(0)).toBe(0);
    expect(beltSpeed(4)).toBeGreaterThan(0);
    expect(beltSpeed(16)).toBeGreaterThan(beltSpeed(4));
    expect(beltSpeed(1e6)).toBe(BELT.maxPxPerSecond);
  });

  test('chevrons stay where they are while the belt is stopped or the pace is nil', () => {
    expect(advancePhase(5, 1, 20, true)).toBe(5);
    expect(advancePhase(5, 1, 0, false)).toBe(5);
    expect(advancePhase(5, 0.5, 20, false)).toBe(15);
    expect(advancePhase(5, 1, 20, false)).toBeCloseTo(9);
  });
});

describe('a stopped belt', () => {
  const queued = (part: number, port: string, count: number, size: number): LineReading => ({ part, port, place: 'queued', count, size, items: [] });
  const wire = (id: number, to: number, carries: 'change' | 'signal' = 'change') => ({ id, to, toPort: 'in', carries });

  test('is a work wire whose target queue holds all it can', () => {
    const lines = [queued(2, 'in', 3, 3), queued(3, 'in', 2, 3), queued(4, 'in', 3, 3)];
    expect([...stoppedWires(lines, [wire(1, 2), wire(2, 3), wire(3, 5)])]).toEqual([1]);
  });

  test('is never a signal wire, and a line that is not a queue does not stop a belt', () => {
    const lines: LineReading[] = [queued(2, 'in', 3, 3), { part: 4, port: '', place: 'in work', count: 1, size: 1, items: [] }];
    expect([...stoppedWires(lines, [wire(1, 2, 'signal'), wire(2, 4)])]).toEqual([]);
  });
});
