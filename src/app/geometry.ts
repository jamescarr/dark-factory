/** Where the view sits on the board, in world pixels. Pure functions, no DOM. */
import type { Carries } from '../engine/item';
import type { PortRow } from '../engine/part';

export const CELL = 24;
export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 1.5;

export interface Point {
  x: number;
  y: number;
}

export interface View {
  /** World coordinates of the canvas's top-left corner. */
  x: number;
  y: number;
  /** Scale: screen pixels per world pixel. */
  k: number;
}

/** The world point under screen point `s`. */
export function toWorld(view: View, s: Point): Point {
  return { x: s.x / view.k + view.x, y: s.y / view.k + view.y };
}

/** Move the view so the world follows a pointer that moved (dx, dy) screen pixels. */
export function panBy(view: View, dx: number, dy: number): View {
  return { x: view.x - dx / view.k, y: view.y - dy / view.k, k: view.k };
}

/** Scale the view by `factor`, clamped, keeping the world point under screen point `s` under it. */
export function zoomAt(view: View, s: Point, factor: number): View {
  const k = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, view.k * factor));
  const p = toWorld(view, s);
  return { x: p.x - s.x / k, y: p.y - s.y / k, k };
}

/** The first view: the world origin at the middle of the canvas, at 1:1. */
export function homeView(width: number, height: number): View {
  return { x: -width / 2, y: -height / 2, k: 1 };
}

/** A part's body on the board, in world pixels. Every body is this size; a part's position is its top-left corner. */
export const PART = { w: 192, h: 72 } as const;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Screen pixels at each edge of the canvas that something else covers. */
export interface Inset {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The nearest grid line. Never `-0`, which would not survive a save. */
export function snap(v: number): number {
  return Math.round(v / CELL) * CELL + 0;
}

/** The part under a world point; the last in the list wins, as it is drawn on top. */
export function partAt(parts: Iterable<{ id: number; x: number; y: number }>, p: Point): number | null {
  let hit: number | null = null;
  for (const part of parts) {
    if (p.x >= part.x && p.x < part.x + PART.w && p.y >= part.y && p.y < part.y + PART.h) hit = part.id;
  }
  return hit;
}

/** Room kept between parts placed one after another: wires and port names need it. */
export const GAP = { x: 6 * CELL, y: CELL } as const;

/** Rings of slots searched around the middle before placing on top of another part. */
const RINGS = 8;

/** 0, 1, -1, 2, -2 ... n: the nearest offsets first, right before left. */
function offsets(n: number): number[] {
  const out = [0];
  for (let i = 1; i <= n; i++) out.push(i, -i);
  return out;
}

/** The free grid slot nearest a world point, so parts placed one after another never stack. */
export function freeSpot(parts: Iterable<{ x: number; y: number }>, centre: Point): Point {
  const taken = [...parts];
  const base = { x: snap(centre.x - PART.w / 2), y: snap(centre.y - PART.h / 2) };
  const free = (p: Point) => taken.every(t => Math.abs(t.x - p.x) >= PART.w || Math.abs(t.y - p.y) >= PART.h);
  for (let ring = 0; ring <= RINGS; ring++) {
    const steps = offsets(ring);
    for (const dy of steps) {
      for (const dx of steps) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const spot = { x: base.x + dx * (PART.w + GAP.x), y: base.y + dy * (PART.h + GAP.y) };
        if (free(spot)) return spot;
      }
    }
  }
  return base;
}

/** The view moved by the least amount that brings `rect` inside the canvas, clear of `cover` and `margin` screen pixels from every edge. */
export function reveal(view: View, rect: Rect, width: number, height: number, cover: Inset, margin: number): View {
  const left = view.x + (cover.left + margin) / view.k;
  const right = view.x + (width - cover.right - margin) / view.k;
  const top = view.y + (cover.top + margin) / view.k;
  const bottom = view.y + (height - cover.bottom - margin) / view.k;
  const shift = (low: number, high: number, from: number, to: number) =>
    from < low || to - from > high - low ? from - low : to > high ? to - high : 0;
  return {
    x: view.x + shift(left, right, rect.x, rect.x + rect.w),
    y: view.y + shift(top, bottom, rect.y, rect.y + rect.h),
    k: view.k,
  };
}

/** Wires. `stub` is how far a wire runs straight out of an output and into an input; `clear` is the room a loop-back lane keeps from a body; a wire whose ends are at least `forward` apart goes straight across; `corner` rounds its bends. */
export const WIRE = { stub: 24, clear: 12, forward: 48, corner: 8 } as const;

/** A port on the board: where its wire meets the body. Inputs sit on the left edge and outputs on the right, each side spread evenly in row order. */
export interface PortPoint extends Point {
  readonly name: string;
  readonly dir: 'in' | 'out';
  readonly carries: Carries;
}

export function portPoints(at: Point, ports: readonly PortRow[]): PortPoint[] {
  const total = { in: 0, out: 0 };
  for (const port of ports) total[port.dir]++;
  const seen = { in: 0, out: 0 };
  return ports.map(port => {
    const n = seen[port.dir]++;
    return {
      name: port.name,
      dir: port.dir,
      carries: port.carries,
      x: at.x + (port.dir === 'out' ? PART.w : 0),
      y: at.y + (PART.h * (n + 1)) / (total[port.dir] + 1),
    };
  });
}

/** The port nearest `p` within `radius`; the first of equals. */
export function nearestPort<T extends Point>(ports: Iterable<T>, p: Point, radius: number): T | null {
  let best: T | null = null;
  let far = radius;
  for (const port of ports) {
    const d = Math.hypot(port.x - p.x, port.y - p.y);
    if (d <= far) {
      best = port;
      far = d;
    }
  }
  return best;
}

/**
 * The corners of a wire from an output at `from` to an input at `to`, avoiding `bodies` where it
 * can. With the input well to the right the wire goes straight across, or through one elbow.
 * Otherwise it loops back: out of the output, along a horizontal lane clear of every body in its
 * span, and into the input from the left. The lane is the clear one that costs the least travel,
 * and a vertical leg through a body costs more than any lane; of equal lanes the lower wins.
 */
export function route(from: Point, to: Point, bodies: readonly Rect[]): Point[] {
  if (to.x - from.x >= WIRE.forward) {
    if (from.y === to.y) return [from, to];
    const mid = (from.x + to.x) / 2;
    return [from, { x: mid, y: from.y }, { x: mid, y: to.y }, to];
  }
  const out = from.x + WIRE.stub;
  const into = to.x - WIRE.stub;
  const low = Math.min(out, into);
  const high = Math.max(out, into);
  const near = bodies.filter(b => b.x < high && b.x + b.w > low);
  const blocked = (lane: number) => near.some(b => lane > b.y - WIRE.clear && lane < b.y + b.h + WIRE.clear);
  const through = (x: number, a: number, b: number) =>
    bodies.filter(body => body.x < x && x < body.x + body.w && body.y < Math.max(a, b) && body.y + body.h > Math.min(a, b)).length;
  const lanes = [(from.y + to.y) / 2];
  for (const b of near) lanes.push(b.y - WIRE.clear, b.y + b.h + WIRE.clear);
  let lane = lanes[0]!;
  let best = Infinity;
  for (const candidate of lanes) {
    if (blocked(candidate)) continue;
    const cost =
      Math.abs(candidate - from.y) + Math.abs(candidate - to.y) + 1e5 * (through(out, from.y, candidate) + through(into, candidate, to.y));
    if (cost < best || (cost === best && candidate > lane)) {
      best = cost;
      lane = candidate;
    }
  }
  const corners = [from, { x: out, y: from.y }, { x: out, y: lane }, { x: into, y: lane }, { x: into, y: to.y }, to];
  return corners.filter((p, i) => i === 0 || p.x !== corners[i - 1]!.x || p.y !== corners[i - 1]!.y);
}

/** The distance from `p` to the nearest point on a path of axis-aligned or straight segments. */
export function distanceToPath(path: readonly Point[], p: Point): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}
