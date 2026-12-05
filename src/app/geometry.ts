/** Where the view sits on the board, in world pixels. Pure functions, no DOM. */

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
export const PART = { w: 144, h: 72 } as const;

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
        const spot = { x: base.x + dx * (PART.w + CELL), y: base.y + dy * (PART.h + CELL) };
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
