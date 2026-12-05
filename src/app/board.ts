/**
 * The board: a canvas that pans and zooms, with a grid and the placed parts on it. A part is
 * selected, dragged, moved and removed here by pointer or keyboard; every change goes out through
 * the host, which owns the run. Bodies come from one routine and know no part's kind. It redraws
 * only when something it shows changes.
 */
import type { PartRow } from '../engine/part';
import { drawBody, readTheme, type Theme } from './body';
import { CELL, PART, homeView, panBy, partAt, reveal, snap, toWorld, zoomAt, type Inset, type Point, type View } from './geometry';

export interface BoardPart {
  readonly id: number;
  readonly kind: string;
  readonly x: number;
  readonly y: number;
}

/** What the board needs from the page: the parts placed, their rows, and the ways to change them. */
export interface BoardHost {
  /** Every part in the order it was placed. */
  parts(): Iterable<BoardPart>;
  part(id: number): BoardPart | undefined;
  row(kind: string): PartRow | undefined;
  move(id: number, x: number, y: number): void;
  remove(id: number): void;
  /** The selection changed. */
  selected(id: number | null): void;
  /** Screen pixels at the canvas's edges that a panel covers. */
  cover(): Inset;
}

/** Wheel zoom per pixel of delta, and the larger rate a trackpad pinch reports with ctrlKey. */
const WHEEL_RATE = 0.0015;
const PINCH_RATE = 0.01;
/** Screen pixels one arrow key press pans. */
const KEY_PAN = 48;
/** Scale factor of one `+` or `-` key press. */
const KEY_ZOOM = 1.25;
/** Every this many grid lines, one is drawn brighter. */
const MAJOR_EVERY = 5;
const MINOR_ALPHA = 0.04;
const MAJOR_ALPHA = 0.1;
/** Screen pixels a press may move and still be a click. */
const TAP_SLOP = 4;
/** Screen pixels kept between a revealed part and the edge of what is visible. */
const REVEAL_MARGIN = 24;

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Drag {
  readonly id: number;
  readonly pointer: number;
  /** Where inside the body the pointer took hold. */
  readonly dx: number;
  readonly dy: number;
  x: number;
  y: number;
}

export class Board {
  view: View = homeView(0, 0);
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pointers = new Map<number, Point>();
  private readonly gridColor: string;
  private readonly theme: Theme;
  private selection: number | null = null;
  private drag: Drag | null = null;
  /** A press on empty board that has not moved: released where it began, it clears the selection. */
  private tap: { pointer: number; at: Point } | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly host: BoardHost,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    this.ctx = ctx;
    this.theme = readTheme(canvas);
    this.gridColor = this.theme.focus;
    new ResizeObserver(() => this.resize()).observe(canvas);
    void document.fonts?.ready.then(() => this.schedule());
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.cancel(e));
    canvas.addEventListener('pointerleave', () => canvas.classList.remove('over-part'));
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('keydown', e => this.key(e));
    this.resize();
  }

  private screen(e: PointerEvent | WheelEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left - this.canvas.clientLeft, y: e.clientY - r.top - this.canvas.clientTop };
  }

  /** Keep the world point at the middle of the canvas where it was, resize the backing store, draw. */
  private resize(): void {
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    this.view = { ...this.view, x: this.view.x + (this.width - width) / (2 * this.view.k), y: this.view.y + (this.height - height) / (2 * this.view.k) };
    this.width = width;
    this.height = height;
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.draw();
  }

  private setView(view: View): void {
    this.view = view;
    this.schedule();
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  get selected(): number | null {
    return this.selection;
  }

  /** The world point at the middle of the canvas. */
  centre(): Point {
    return toWorld(this.view, { x: this.width / 2, y: this.height / 2 });
  }

  /** Draw again: something the board shows changed. */
  invalidate(): void {
    this.schedule();
  }

  select(id: number | null, bring = false): void {
    this.selection = id;
    this.host.selected(id);
    if (id !== null && bring) this.bring(id);
    this.schedule();
  }

  /** Pan the least that shows a part clear of the panels over the canvas. */
  private bring(id: number): void {
    const part = this.host.part(id);
    if (!part) return;
    const view = reveal(this.view, { x: part.x, y: part.y, w: PART.w, h: PART.h }, this.width, this.height, this.host.cover(), REVEAL_MARGIN);
    if (view.x !== this.view.x || view.y !== this.view.y) this.setView(view);
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    const at = this.screen(e);
    const first = this.pointers.size === 0;
    this.pointers.set(e.pointerId, at);
    // A second pointer is a pinch: it ends a drag and a click.
    this.drag = null;
    this.tap = null;
    if (!first) return;
    const world = toWorld(this.view, at);
    const hit = partAt(this.host.parts(), world);
    const part = hit === null ? undefined : this.host.part(hit);
    if (part) {
      this.drag = { id: part.id, pointer: e.pointerId, dx: world.x - part.x, dy: world.y - part.y, x: part.x, y: part.y };
      this.select(part.id);
    } else {
      this.tap = { pointer: e.pointerId, at };
    }
  }

  private move(e: PointerEvent): void {
    const before = this.pointers.get(e.pointerId);
    const now = this.screen(e);
    if (!before) {
      this.canvas.classList.toggle('over-part', partAt(this.host.parts(), toWorld(this.view, now)) !== null);
      return;
    }
    const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    this.pointers.set(e.pointerId, now);
    if (this.tap && Math.hypot(now.x - this.tap.at.x, now.y - this.tap.at.y) > TAP_SLOP) this.tap = null;
    const drag = this.drag;
    if (drag && drag.pointer === e.pointerId) {
      const world = toWorld(this.view, now);
      drag.x = snap(world.x - drag.dx);
      drag.y = snap(world.y - drag.dy);
      this.schedule();
      return;
    }
    const other = others[0];
    if (!other || others.length > 1) {
      if (!other) this.setView(panBy(this.view, now.x - before.x, now.y - before.y));
      return;
    }
    // Two pointers: pan by the midpoint's move, zoom by the change in their distance.
    const oldMid = { x: (before.x + other.x) / 2, y: (before.y + other.y) / 2 };
    const mid = { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 };
    const oldDist = Math.hypot(before.x - other.x, before.y - other.y);
    const dist = Math.hypot(now.x - other.x, now.y - other.y);
    let view = panBy(this.view, mid.x - oldMid.x, mid.y - oldMid.y);
    if (oldDist > 0) view = zoomAt(view, mid, dist / oldDist);
    this.setView(view);
  }

  private up(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    const drag = this.drag;
    if (drag && drag.pointer === e.pointerId) {
      this.drag = null;
      const part = this.host.part(drag.id);
      if (part && (part.x !== drag.x || part.y !== drag.y)) this.host.move(drag.id, drag.x, drag.y);
      this.schedule();
    }
    if (this.tap && this.tap.pointer === e.pointerId) {
      this.tap = null;
      this.select(null);
    }
  }

  /** The system took the pointer back: a drag ends where it began and nothing is selected or changed. */
  private cancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    this.drag = null;
    this.tap = null;
    this.schedule();
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.setView(zoomAt(this.view, this.screen(e), Math.exp(-e.deltaY * (e.ctrlKey ? PINCH_RATE : WHEEL_RATE))));
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const centre = { x: this.width / 2, y: this.height / 2 };
    const arrow = ARROWS[e.key];
    const part = this.selection === null ? undefined : this.host.part(this.selection);
    if (arrow && part && !e.shiftKey) {
      this.host.move(part.id, part.x + arrow[0] * CELL, part.y + arrow[1] * CELL);
      this.bring(part.id);
      this.schedule();
    } else if (arrow) this.setView(panBy(this.view, -arrow[0] * KEY_PAN, -arrow[1] * KEY_PAN));
    else if (e.key === 'n' || e.key === 'N') {
      const ids = [...this.host.parts()].map(p => p.id);
      if (ids.length === 0) return;
      const at = this.selection === null ? -1 : ids.indexOf(this.selection);
      const step = e.shiftKey ? -1 : 1;
      const next = at < 0 ? (step > 0 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length;
      this.select(ids[next]!, true);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && part) {
      this.host.remove(part.id);
      this.select(null);
    } else if (e.key === 'Escape' && this.selection !== null) this.select(null);
    else if (e.key === '+' || e.key === '=') this.setView(zoomAt(this.view, centre, KEY_ZOOM));
    else if (e.key === '-' || e.key === '_') this.setView(zoomAt(this.view, centre, 1 / KEY_ZOOM));
    else if (e.key === 'f' || e.key === 'F') this.setView(homeView(this.width, this.height));
    else return;
    e.preventDefault();
  }

  private draw(): void {
    const ctx = this.ctx;
    const d = this.dpr;
    const { x, y, k } = this.view;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.setTransform(d * k, 0, 0, d * k, -x * d * k, -y * d * k);
    const far = toWorld(this.view, { x: this.width, y: this.height });
    const first = Math.floor(x / CELL);
    const last = Math.ceil(far.x / CELL);
    const top = Math.floor(y / CELL);
    const bottom = Math.ceil(far.y / CELL);
    ctx.strokeStyle = this.gridColor;
    ctx.lineWidth = 1 / k;
    for (const major of [false, true]) {
      ctx.globalAlpha = major ? MAJOR_ALPHA : MINOR_ALPHA;
      ctx.beginPath();
      for (let i = first; i <= last; i++) {
        if (i % MAJOR_EVERY === 0 !== major) continue;
        ctx.moveTo(i * CELL, y);
        ctx.lineTo(i * CELL, far.y);
      }
      for (let j = top; j <= bottom; j++) {
        if (j % MAJOR_EVERY === 0 !== major) continue;
        ctx.moveTo(x, j * CELL);
        ctx.lineTo(far.x, j * CELL);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    this.drawParts(far);
  }

  /** Every part in placement order, the one being dragged last and where it is dragged to. */
  private drawParts(far: Point): void {
    const { x, y, k } = this.view;
    const drag = this.drag;
    const body = (kind: string, px: number, py: number, id: number) => {
      const row = this.host.row(kind);
      if (!row || px > far.x || py > far.y || px + PART.w < x || py + PART.h < y) return;
      drawBody(this.ctx, px, py, row, id === this.selection, this.theme, k);
    };
    for (const part of this.host.parts()) if (!drag || drag.id !== part.id) body(part.kind, part.x, part.y, part.id);
    const dragged = drag && this.host.part(drag.id);
    if (drag && dragged) body(dragged.kind, drag.x, drag.y, drag.id);
  }
}
