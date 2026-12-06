/**
 * What a belt is: its width, its chevrons and how they slide. The geometry and the pace of a belt, apart from
 * the canvas it is drawn on. No DOM, no clock: the caller says where the chevrons are.
 */
import type { Carries } from '../engine/item';
import type { LineReading } from '../engine/readings';
import type { Point } from './geometry';

/**
 * Placeholders until the balance bullet. A belt is `half` either side of its centre line, in world pixels; a
 * chevron comes every `pitch` and keeps `arm` clear of every bend and end; its chevrons slide
 * `pxPerMinute` per game minute the clock runs each wall second, up to `maxPxPerSecond`, so a fast clock never strobes.
 */
export const BELT = { half: 6, pitch: 16, arm: 4, pxPerMinute: 4, maxPxPerSecond: 160 } as const;

/** What a belt is doing now: where its chevrons are along it, and whether it is held by a full queue. */
export interface Flow {
  /** How far along the belt, in world pixels, a chevron has slid; any value, taken modulo the pitch. */
  readonly phase: number;
  readonly stopped: boolean;
}

/** A chevron's centre and the unit direction it points. */
export interface Chevron extends Point {
  readonly dx: number;
  readonly dy: number;
}

/** The path without a corner that repeats the one before it. */
export function clean(path: readonly Point[]): Point[] {
  return path.filter((p, i) => i === 0 || p.x !== path[i - 1]!.x || p.y !== path[i - 1]!.y);
}

/**
 * The path moved `d` pixels to the left of its direction of travel (right, when negative), each bend
 * mitred so the result stays parallel to the path.
 */
export function offsetPath(path: readonly Point[], d: number): Point[] {
  const p = clean(path);
  const normals: Point[] = [];
  for (let i = 1; i < p.length; i++) {
    const dx = p[i]!.x - p[i - 1]!.x;
    const dy = p[i]!.y - p[i - 1]!.y;
    const len = Math.hypot(dx, dy);
    normals.push({ x: dy / len, y: -dx / len });
  }
  return p.map((pt, i) => {
    const a = normals[i - 1] ?? normals[i];
    const b = normals[i] ?? normals[i - 1];
    if (!a || !b) return pt;
    const scale = 1 + a.x * b.x + a.y * b.y;
    if (scale < 1e-6) return { x: pt.x + a.x * d, y: pt.y + a.y * d };
    return { x: pt.x + ((a.x + b.x) * d) / scale, y: pt.y + ((a.y + b.y) * d) / scale };
  });
}

/**
 * Where the chevrons are on a path whose chevrons have slid `phase` pixels: one every `BELT.pitch`
 * along its length, each on a straight run and `BELT.arm` from either end of it, and none in the last `endMargin` pixels.
 */
export function chevrons(path: readonly Point[], phase: number, endMargin: number): Chevron[] {
  const p = clean(path);
  let total = 0;
  for (let i = 1; i < p.length; i++) total += Math.hypot(p[i]!.x - p[i - 1]!.x, p[i]!.y - p[i - 1]!.y);
  const offset = ((phase % BELT.pitch) + BELT.pitch) % BELT.pitch;
  const out: Chevron[] = [];
  let start = 0;
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1]!;
    const b = p[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const low = start + BELT.arm;
    const high = Math.min(start + len - BELT.arm, total - endMargin);
    for (let s = offset + Math.ceil((low - offset) / BELT.pitch) * BELT.pitch; s <= high; s += BELT.pitch) {
      const dx = (b.x - a.x) / len;
      const dy = (b.y - a.y) / len;
      out.push({ x: a.x + dx * (s - start), y: a.y + dy * (s - start), dx, dy });
    }
    start += len;
  }
  return out;
}

/** World pixels per second the chevrons slide while the clock runs `minutesPerSecond` game minutes each second. */
export function beltSpeed(minutesPerSecond: number): number {
  return Math.min(BELT.maxPxPerSecond, Math.max(0, minutesPerSecond) * BELT.pxPerMinute);
}

/** Where a belt's chevrons are after `seconds` more: they stay where they are while the belt is stopped. */
export function advancePhase(phase: number, seconds: number, speed: number, stopped: boolean): number {
  return stopped ? phase : (phase + speed * seconds) % BELT.pitch;
}

/** The work wires whose input queue holds all it can. */
export function stoppedWires(lines: readonly LineReading[], wires: Iterable<{ id: number; to: number; toPort: string; carries: Carries }>): Set<number> {
  const out = new Set<number>();
  for (const wire of wires) {
    if (wire.carries === 'signal') continue;
    if (lines.some(l => l.place === 'queued' && l.part === wire.to && l.port === wire.toPort && l.size > 0 && l.count >= l.size)) out.add(wire.id);
  }
  return out;
}
