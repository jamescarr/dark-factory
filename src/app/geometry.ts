/** Where the view sits on the board, in world pixels. Pure functions, no DOM. */
import type { Carries } from '../engine/item';
import type { PortRow } from '../engine/part';

export const CELL = 24;
/**
 * Board type: `world` is the smallest size the board writes text at, in world pixels, and `screen` the least
 * any text on the board may measure on screen. The view zooms out only as far as keeps the one at the other.
 */
export const TEXT = { world: 11, screen: 11 } as const;
export const MIN_ZOOM = TEXT.screen / TEXT.world;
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

/** The distance between two parts' bodies at `a` and `b`, in world pixels: zero when they touch or overlap. */
/**
 * The part whose body a body at `at` would overlap, or null when the place is free. Bodies that only
 * touch along an edge do not overlap. `except` is a part being moved, which never covers itself.
 */
export function covering(parts: Iterable<{ id: number; x: number; y: number }>, at: Point, except?: number): number | null {
  for (const part of parts) {
    if (part.id !== except && part.x < at.x + PART.w && at.x < part.x + PART.w && part.y < at.y + PART.h && at.y < part.y + PART.h) return part.id;
  }
  return null;
}

export function bodyGap(a: Point, b: Point): number {
  const dx = Math.max(0, a.x - (b.x + PART.w), b.x - (a.x + PART.w));
  const dy = Math.max(0, a.y - (b.y + PART.h), b.y - (a.y + PART.h));
  return Math.hypot(dx, dy);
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

/** Wires. `stub` is how far a wire runs straight out of an output and into an input; `clear` is the room a wire keeps from a body it goes round; a wire whose ends are at least `forward` apart goes across with one elbow when nothing is in the way. Every bend is square. */
export const WIRE = { stub: 24, clear: 12, forward: 48 } as const;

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

/** A port's name is written `gap` past its port, outside the body, `lift` above its wire, and no nearer than `pitch` to the next name on its side. */
export const PORT_NAME = { gap: 6, lift: 4, pitch: TEXT.world + 1 } as const;

/** Where a port's name is written, with its baseline at (x, y): an input's name ends at x, to the left of the body, and an output's starts there. */
export interface NameSpot extends Point {
  readonly name: string;
  readonly dir: 'in' | 'out';
}

/**
 * Where each port's name is written, in row order. Evenly spread ports put each name over its own port's wire;
 * a side whose ports are nearer than the names have room for fans them out round its middle, so no two touch.
 */
export function nameSpots(at: Point, ports: readonly PortRow[]): NameSpot[] {
  const total = { in: 0, out: 0 };
  for (const port of ports) total[port.dir]++;
  const seen = { in: 0, out: 0 };
  return ports.map(port => {
    const n = seen[port.dir]++;
    const step = Math.max(PART.h / (total[port.dir] + 1), PORT_NAME.pitch);
    return {
      name: port.name,
      dir: port.dir,
      x: at.x + (port.dir === 'out' ? PART.w + PORT_NAME.gap : -PORT_NAME.gap),
      y: at.y + PART.h / 2 + (n - (total[port.dir] - 1) / 2) * step - PORT_NAME.lift,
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

/** True when the point is on a body or inside it. */
function within(b: Rect, p: Point): boolean {
  return p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
}

/** True when an axis-aligned segment comes within `WIRE.clear` of a body: the room a wire keeps beside it. */
function grazes(a: Point, b: Point, r: Rect): boolean {
  return (
    Math.min(a.x, b.x) < r.x + r.w + WIRE.clear &&
    Math.max(a.x, b.x) > r.x - WIRE.clear &&
    Math.min(a.y, b.y) < r.y + r.h + WIRE.clear &&
    Math.max(a.y, b.y) > r.y - WIRE.clear
  );
}

/**
 * The corners of a wire from an output at `from` to an input at `to`, avoiding `bodies`. With the
 * input well to the right the wire goes straight across, or through one elbow at the clear spot
 * nearest halfway, as long as that leaves `WIRE.clear` beside every other body. When no such
 * wire exists, and whenever the input is not well to the right, it goes round: out of the output,
 * along a horizontal lane clear of every body in its span, and into the input from the left. The
 * lane is the clear one that costs the least travel, and a vertical leg through a body costs more
 * than any lane; of equal lanes the lower wins. The two bodies the wire joins are never in its way.
 */
export function route(from: Point, to: Point, bodies: readonly Rect[]): Point[] {
  if (to.x - from.x >= WIRE.forward) {
    const others = bodies.filter(b => !within(b, from) && !within(b, to));
    const clear = (path: readonly Point[]) => path.every((p, i) => i === 0 || !others.some(b => grazes(path[i - 1]!, p, b)));
    if (from.y === to.y) {
      if (clear([from, to])) return [from, to];
    } else {
      const mid = (from.x + to.x) / 2;
      const xs = [mid];
      for (const b of others) xs.push(b.x - WIRE.clear, b.x + b.w + WIRE.clear);
      const reachable = xs.filter(x => x >= from.x + WIRE.stub && x <= to.x - WIRE.stub).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
      for (const x of reachable) {
        const path = [from, { x, y: from.y }, { x, y: to.y }, to];
        if (clear(path)) return path;
      }
    }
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

/** The point a fraction (0 to 1) of the way along a path, measured by its length. */
export function pointAlong(path: readonly Point[], fraction: number): Point {
  const first = path[0];
  if (!first) return { x: 0, y: 0 };
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  let left = Math.max(0, Math.min(1, fraction)) * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= length && length > 0) return { x: a.x + ((b.x - a.x) * left) / length, y: a.y + ((b.y - a.y) * left) / length };
    left -= length;
  }
  return path[path.length - 1]!;
}

/** The view that shows every rect with `margin` screen pixels around, as large as 1:1 and no smaller than the zoom limit, centred. The home view when there are none. */
export function fitView(rects: readonly Rect[], width: number, height: number, margin: number): View {
  if (rects.length === 0) return homeView(width, height);
  const left = Math.min(...rects.map(r => r.x));
  const top = Math.min(...rects.map(r => r.y));
  const right = Math.max(...rects.map(r => r.x + r.w));
  const bottom = Math.max(...rects.map(r => r.y + r.h));
  const room = { w: Math.max(1, width - 2 * margin), h: Math.max(1, height - 2 * margin) };
  const k = Math.max(MIN_ZOOM, Math.min(1, room.w / (right - left), room.h / (bottom - top)));
  return { x: (left + right) / 2 - width / (2 * k), y: (top + bottom) / 2 - height / (2 * k), k };
}
