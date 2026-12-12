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

/**
 * A tile's kind is written from `left` (past the role's stripe and the icon) to `pad` short of the right edge, at the largest of
 * `sizes` at which it fits, a letter being `char` of the size wide (JetBrains Mono), so no tile name is cut short at the default zoom.
 */
export const KIND = { left: 48, pad: 12, sizes: [13, 12, 11], char: 0.6 } as const;

/** The size a tile writes `kind` at, in pixels: the largest of `KIND.sizes` it fits at, or the smallest when it fits none. */
export function kindSize(kind: string): number {
  const room = PART.w - KIND.left - KIND.pad;
  return KIND.sizes.find(size => kind.length * size * KIND.char <= room) ?? Math.min(...KIND.sizes);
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

/**
 * The part whose body is nearer a body at `at` than `ROOM` (`ROOM.side` across and `ROOM.stacked` up or down), overlapping it
 * or not, or null when the place keeps its room from every part. `except` is a part being moved, which never crowds itself.
 */
export function crowding(parts: Iterable<{ id: number; x: number; y: number }>, at: Point, except?: number): number | null {
  for (const part of parts) {
    if (part.id === except) continue;
    if (part.x < at.x + PART.w + ROOM.side && at.x < part.x + PART.w + ROOM.side && part.y < at.y + PART.h + ROOM.stacked && at.y < part.y + PART.h + ROOM.stacked) return part.id;
  }
  return null;
}

/**
 * True when a part pointed at `pointed` keeps its room from every part there, and the edge of what the canvas shows pulled it in
 * to `landed` (see `inward`), over or nearer a part than that room: the edge, not the player's aim, put it too close.
 */
export function squeezed(parts: readonly { id: number; x: number; y: number }[], pointed: Point, landed: Point): boolean {
  return (pointed.x !== landed.x || pointed.y !== landed.y) && crowding(parts, landed) !== null && crowding(parts, pointed) === null;
}

/** The distance between two parts' bodies at `a` and `b`, in world pixels: zero when they touch or overlap. */
export function bodyGap(a: Point, b: Point): number {
  const gap = bodyGaps(a, b);
  return Math.hypot(gap.x, gap.y);
}

/** The clear distance between two parts' bodies at `a` and `b` along each axis, in world pixels: zero along an axis where they overlap. */
export function bodyGaps(a: Point, b: Point): Point {
  return {
    x: Math.max(0, a.x - (b.x + PART.w), b.x - (a.x + PART.w)),
    y: Math.max(0, a.y - (b.y + PART.h), b.y - (a.y + PART.h)),
  };
}

/** World pixels a part keeps inside what the canvas shows past each edge of its body. */
export interface Room {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/**
 * World pixels a part placed at the edge of what the canvas shows keeps inside it past each edge of its body: on a side with any
 * port, `edge` holds the stub of its wire and the first items of its line; above and below, `lane` holds a wire that goes round the
 * body. Port names show only on demand and lines are cut at the edge, so neither widens it. Placeholders until the balance bullet.
 */
export const MARGIN = { edge: 48, lane: 36 } as const;

/**
 * The room every tile keeps from every other, wired to it or not, in world pixels between the two bodies, side by side or one
 * above the other: no tile is placed or moved nearer another than this. Port names show on demand, so side by side it is the room
 * of a line of items and its count; stacked, the room of a wire that runs between the two rows.
 */
export const ROOM = { side: 96, stacked: 72 } as const;

/** How far past each edge of its body a part keeps inside what the canvas shows: `MARGIN.edge` on a side with a port, `MARGIN.lane` above and below. */
export function partRoom(ports: readonly PortRow[]): Room {
  const side = (dir: 'in' | 'out') => (ports.some(p => p.dir === dir) ? MARGIN.edge : 0);
  const lane = ports.length > 0 ? MARGIN.lane : 0;
  return { left: side('in'), right: side('out'), top: lane, bottom: lane };
}

/** A stretch of the board from left to right, in world pixels. */
export interface Span {
  readonly left: number;
  readonly right: number;
}

/** The whole board: nothing is cut at an edge. */
export const UNBOUNDED: Span = { left: -Infinity, right: Infinity };

/** The world x range the canvas shows, clear of `cover`. */
export function shownSpan(view: View, width: number, cover: Inset): Span {
  return { left: view.x + cover.left / view.k, right: view.x + (width - cover.right) / view.k };
}

/** The body of a part at `at` with `room` round it, in world pixels. */
export function roomRect(at: Point, room: Room): Rect {
  return { x: at.x - room.left, y: at.y - room.top, w: PART.w + room.left + room.right, h: PART.h + room.top + room.bottom };
}

/**
 * Where a part at `at` lands so that its body and the `room` round it lie inside what the canvas shows,
 * clear of `cover`: moved in by whole cells, and not at all when they already do. Where the canvas is too
 * narrow or too short for both, the left and the top edges are kept.
 */
export function inward(at: Point, room: Room, view: View, width: number, height: number, cover: Inset): Point {
  const shown = shownSpan(view, width, cover);
  const shift = (from: number, before: number, size: number, after: number, low: number, high: number) => {
    let to = from;
    const over = to + size + after - high;
    if (over > 0) to -= Math.ceil(over / CELL) * CELL;
    const under = low - (to - before);
    if (under > 0) to += Math.ceil(under / CELL) * CELL;
    return to;
  };
  return {
    x: shift(at.x, room.left, PART.w, room.right, shown.left, shown.right),
    y: shift(at.y, room.top, PART.h, room.bottom, view.y + cover.top / view.k, view.y + (height - cover.bottom) / view.k),
  };
}

/**
 * Where a part dragged from `from` toward `to` stops so that its body and the stubs and wires in `room` stay
 * inside what the canvas shows, clear of `cover`: at `to` where they show there, else at the last spot toward that edge where
 * they do (see `inward`). A part that began past that spot, as a layout may start it, moves only back toward the middle.
 */
export function dragStop(from: Point, to: Point, room: Room, view: View, width: number, height: number, cover: Inset): Point {
  const kept = inward(to, room, view, width, height, cover);
  const stop = (at: number, edge: number, start: number) => (at > edge ? Math.max(edge, Math.min(at, start)) : Math.min(edge, Math.max(at, start)));
  return { x: stop(to.x, kept.x, from.x), y: stop(to.y, kept.y, from.y) };
}

/**
 * How a move of a placed part from `from` toward `want` ends, by a drag let go or one arrow-key press: where it stops (see
 * `dragStop`), `same` when it was asked to go nowhere, or `edge` when the edge of what the canvas shows keeps it where it is.
 */
export function moveEnd(from: Point, want: Point, room: Room, view: View, width: number, height: number, cover: Inset): Point | 'same' | 'edge' {
  if (want.x === from.x && want.y === from.y) return 'same';
  const to = dragStop(from, want, room, view, width, height, cover);
  return to.x === from.x && to.y === from.y ? 'edge' : to;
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

/**
 * Wires. `stub` is how far a wire runs straight out of an output and into an input, short of where the line of items at a
 * port starts (`ITEM.lead`), so a wire that turns beside a tile never runs through another port's items or count; `clear` is
 * the room a wire keeps from a body it goes round; a wire whose ends are at least `forward` apart goes across with one elbow
 * when nothing is in the way. Every bend is square.
 */
export const WIRE = { stub: 12, clear: 12, forward: 48 } as const;

/** The arrowhead at an input: how far back along its wire it reaches, and how far it spreads either side of the wire. */
export const ARROW = { len: 8, half: 4 } as const;

/**
 * A port on the board: where its wire meets the body. Inputs sit on the left edge and outputs on the right, each side
 * spread evenly in row order. `label` is the baseline its name is written at, which a count beside its line shares.
 */
export interface PortPoint extends Point {
  readonly name: string;
  readonly dir: 'in' | 'out';
  readonly carries: Carries;
  readonly label: number;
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
      label: nameBaseline(at, n, total[port.dir]),
    };
  });
}

/**
 * A port's name is written `gap` past its port, outside the body (over it at the edge of what the canvas shows), `lift` above
 * its wire, so it clears the wire and the items on it, and no nearer than `pitch` to the next name on its side. A letter is at
 * most `char` wide; the plate under a name reaches `ascent` above its baseline, `descent` below it and `pad` past its ends in all.
 */
export const PORT_NAME = { gap: 6, lift: 7, pitch: TEXT.world + 1, char: 7, ascent: 9, descent: 3, pad: 4 } as const;

/** The stretch a plate under `length` letters of board text written at `x` covers: from `x` when `align` is left, up to it when right. */
export function plateSpan(x: number, align: 'left' | 'right', length: number): Span {
  const width = PORT_NAME.char * length;
  const left = align === 'left' ? x : x - width;
  return { left: left - PORT_NAME.pad / 2, right: left + width + PORT_NAME.pad / 2 };
}

/**
 * True when a port's name, written outside the body `PORT_NAME.gap` past the port, would cross the edge of `shown` beyond it:
 * the name is then written on the board's side of its port, over the body (see `nameSpots`).
 */
export function nameInside(port: { readonly x: number; readonly dir: 'in' | 'out'; readonly name: string }, shown: Span): boolean {
  return port.dir === 'in'
    ? plateSpan(port.x - PORT_NAME.gap, 'right', port.name.length).left < shown.left
    : plateSpan(port.x + PORT_NAME.gap, 'left', port.name.length).right > shown.right;
}

/** The baseline of the name of the `n`th of `total` ports on one side of a body at `at`; see `nameSpots`. */
function nameBaseline(at: Point, n: number, total: number): number {
  const step = Math.max(PART.h / (total + 1), PORT_NAME.pitch);
  return at.y + PART.h / 2 + (n - (total - 1) / 2) * step - PORT_NAME.lift;
}

/**
 * Where a port's name is written, with its baseline at (x, y): ending at x when `align` is right, starting there when left.
 * Outside the body an input's name ends to the left of it and an output's starts to the right; over the body it is the other way.
 */
export interface NameSpot extends Point {
  readonly name: string;
  readonly dir: 'in' | 'out';
  readonly align: 'left' | 'right';
}

/**
 * Where each port's name is written, in row order. Evenly spread ports put each name over its own port's wire;
 * a side whose ports are nearer than the names have room for fans them out round its middle, so no two touch.
 * A name whose plate would cross the edge of `shown` outside the body is written on the board's side of its port,
 * over the body, at the same height (see `nameInside`).
 */
export function nameSpots(at: Point, ports: readonly PortRow[], shown: Span = UNBOUNDED): NameSpot[] {
  const total = { in: 0, out: 0 };
  for (const port of ports) total[port.dir]++;
  const seen = { in: 0, out: 0 };
  return ports.map(port => {
    const n = seen[port.dir]++;
    // The baseline is shared with `portPoints`, so a count beside a port's line sits where its name does.
    const edge = at.x + (port.dir === 'out' ? PART.w : 0);
    const out = port.dir === 'out' ? 1 : -1;
    const over = nameInside({ x: edge, dir: port.dir, name: port.name }, shown);
    return {
      name: port.name,
      dir: port.dir,
      align: (port.dir === 'out') !== over ? 'left' : 'right',
      x: edge + (over ? -out : out) * PORT_NAME.gap,
      y: nameBaseline(at, n, total[port.dir]),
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

/** True when the point lies inside a body, not on its edge. */
function inside(b: Rect, p: Point): boolean {
  return p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h;
}

/** True when an axis-aligned segment runs through the inside of a body. Along its edge, or outside it, is clear. */
function cuts(a: Point, b: Point, r: Rect): boolean {
  const across = Math.min(a.x, b.x) < r.x + r.w && Math.max(a.x, b.x) > r.x;
  const down = Math.min(a.y, b.y) < r.y + r.h && Math.max(a.y, b.y) > r.y;
  if (a.y === b.y) return across && a.y > r.y && a.y < r.y + r.h;
  if (a.x === b.x) return down && a.x > r.x && a.x < r.x + r.w;
  return across && down;
}

/**
 * The corners of a wire from an output at `from` to an input at `to`, never through a body it does not
 * start or end in. The wire takes the way `lanes` gives when that way is clear of every body; when it is not,
 * the shortest clear way round with the fewest bends (see `detour`). Only a port boxed in on every side
 * leaves a wire through a body. A body that holds an end inside it, as the part a wire being drawn points
 * into does, is not in the way.
 */
export function route(from: Point, to: Point, bodies: readonly Rect[]): Point[] {
  const path = lanes(from, to, bodies);
  const solid = bodies.filter(b => !inside(b, from) && !inside(b, to));
  if (!path.some((p, i) => i > 0 && solid.some(b => cuts(path[i - 1]!, p, b)))) return path;
  return detour(from, to, solid) ?? path;
}

/** A bend costs as much as this much more wire, so a way round takes the fewest corners it can. */
const BEND = 24;

/** How far a wire runs straight out of `end`, to the right for an output (`way` 1) and to the left into an input (-1): the stub, or half the gap to a body in the way. */
function stubOut(end: Point, way: 1 | -1, bodies: readonly Rect[]): number {
  let room: number = WIRE.stub;
  for (const b of bodies) {
    if (end.y <= b.y || end.y >= b.y + b.h) continue;
    const gap = way > 0 ? b.x - end.x : end.x - (b.x + b.w);
    if (gap >= 0 && gap < WIRE.stub + WIRE.clear) room = Math.min(room, gap / 2);
  }
  return room;
}

/**
 * The shortest way from `from` to `to` that cuts no body, counting each bend as `BEND` more wire; null when there is none.
 * It leaves the output to the right and enters the input from the left, each by a stub (shortened where a body is near),
 * and between them runs on the lines `WIRE.clear` outside every body's edges and through the two stubs' ends.
 */
function detour(from: Point, to: Point, bodies: readonly Rect[]): Point[] | null {
  const start = { x: from.x + stubOut(from, 1, bodies), y: from.y };
  const goal = { x: to.x - stubOut(to, -1, bodies), y: to.y };
  if (bodies.some(b => cuts(from, start, b) || cuts(goal, to, b))) return null;
  const lines = (ends: number[], edges: (b: Rect) => number[]) => [...new Set([...ends, ...bodies.flatMap(edges)])].sort((a, b) => a - b);
  const xs = lines([start.x, goal.x], b => [b.x - WIRE.clear, b.x + b.w + WIRE.clear]);
  const ys = lines([start.y, goal.y], b => [b.y - WIRE.clear, b.y + b.h + WIRE.clear]);
  const wide = xs.length;
  // The bodies each row and each column runs through, so a step is checked against those alone.
  const rows = ys.map(y => bodies.filter(b => y > b.y && y < b.y + b.h));
  const columns = xs.map(x => bodies.filter(b => x > b.x && x < b.x + b.w));
  const point = (n: number): Point => ({ x: xs[n % wide]!, y: ys[Math.floor(n / wide)]! });
  const first = ys.indexOf(start.y) * wide + xs.indexOf(start.x);
  const last = ys.indexOf(goal.y) * wide + xs.indexOf(goal.x);
  // A state is a node and the way the wire came into it: 0 across, 1 down or up.
  const cost = new Float64Array(2 * wide * ys.length).fill(Infinity);
  const back = new Int32Array(cost.length).fill(-1);
  const heap: [number, number][] = [];
  const push = (c: number, s: number) => {
    heap.push([c, s]);
    for (let i = heap.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (heap[up]![0] <= heap[i]![0]) break;
      [heap[up], heap[i]] = [heap[i]!, heap[up]!];
      i = up;
    }
  };
  const pop = (): [number, number] => {
    const top = heap[0]!;
    const end = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = end;
      for (let i = 0; ; ) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l]![0] < heap[m]![0]) m = l;
        if (r < heap.length && heap[r]![0] < heap[m]![0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i]!, heap[m]!];
        i = m;
      }
    }
    return top;
  };
  cost[2 * first] = 0;
  push(0, 2 * first);
  let best = Infinity;
  let end = -1;
  while (heap.length > 0) {
    const [c, s] = pop();
    if (c > cost[s]! || c >= best) continue;
    const node = s >> 1;
    const came = s & 1;
    if (node === last) {
      // The wire goes into the input across: a wire that came down or up turns once more.
      const total = c + (came === 1 ? BEND : 0);
      if (total < best) {
        best = total;
        end = s;
      }
      continue;
    }
    const i = node % wide;
    const j = Math.floor(node / wide);
    const here = point(node);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || ni >= wide || nj < 0 || nj >= ys.length) continue;
      const next = nj * wide + ni;
      const there = point(next);
      const across = dj === 0;
      if ((across ? rows[j]! : columns[i]!).some(b => cuts(here, there, b))) continue;
      const way = across ? 0 : 1;
      const step = c + Math.abs(there.x - here.x) + Math.abs(there.y - here.y) + (way !== came ? BEND : 0);
      const t = 2 * next + way;
      if (step < cost[t]!) {
        cost[t] = step;
        back[t] = s;
        push(step, t);
      }
    }
  }
  if (end < 0) return null;
  const corners: Point[] = [to];
  for (let s = end; s >= 0; s = back[s]!) corners.push(point(s >> 1));
  corners.push(from);
  corners.reverse();
  // Only the corners stay: a point in line with the two either side of it is dropped.
  return corners.filter((p, n) => {
    const a = corners[n - 1];
    const b = corners[n + 1];
    if (!a || !b) return true;
    if (p.x === a.x && p.y === a.y) return false;
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

/**
 * The way a wire takes when nothing is in it. With the
 * input well to the right the wire goes straight across, or through one elbow at the clear spot
 * nearest halfway, as long as that leaves `WIRE.clear` beside every other body. When no such
 * wire exists, and whenever the input is not well to the right, it goes round: out of the output,
 * along a horizontal lane clear of every body in its span, and into the input from the left. The
 * lane is the clear one that costs the least travel, and a vertical leg through a body costs more
 * than any lane; of equal lanes the lower wins. The two bodies the wire joins are never in its way.
 */
function lanes(from: Point, to: Point, bodies: readonly Rect[]): Point[] {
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

/** The least distance from a box to a path of axis-aligned segments: zero when the path touches or crosses it. */
export function boxToPath(box: Rect, path: readonly Point[]): number {
  let best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const dx = Math.max(0, box.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - (box.x + box.w));
    const dy = Math.max(0, box.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - (box.y + box.h));
    best = Math.min(best, Math.hypot(dx, dy));
  }
  return best;
}

/**
 * Of `things` drawn in this order, each along the path `pathOf` gives (null for one not drawn), the one whose path is nearest
 * `p` within `reach`, or null. Of paths as near, the one drawn last wins: it is the one on top, the one the player sees there.
 */
export function nearestPath<T>(things: Iterable<T>, pathOf: (thing: T) => readonly Point[] | null, p: Point, reach: number): T | null {
  let best: T | null = null;
  let far = reach;
  for (const thing of things) {
    const path = pathOf(thing);
    const d = path ? distanceToPath(path, p) : Infinity;
    if (d <= far) {
      best = thing;
      far = d;
    }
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
