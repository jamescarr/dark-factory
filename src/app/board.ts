/**
 * The board: an empty canvas that pans and zooms. It draws a grid and nothing else; parts and
 * wires arrive in later bullets. It redraws only when the view or the canvas size changes.
 */
import { CELL, homeView, panBy, toWorld, zoomAt, type Point, type View } from './geometry';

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

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export class Board {
  view: View = homeView(0, 0);
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pointers = new Map<number, Point>();
  private readonly gridColor: string;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    this.ctx = ctx;
    this.gridColor = getComputedStyle(canvas).getPropertyValue('--cyan').trim();
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e));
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

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.screen(e));
  }

  private move(e: PointerEvent): void {
    const before = this.pointers.get(e.pointerId);
    if (!before) return;
    const now = this.screen(e);
    const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    this.pointers.set(e.pointerId, now);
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
  }

  private wheel(e: WheelEvent): void {
    e.preventDefault();
    this.setView(zoomAt(this.view, this.screen(e), Math.exp(-e.deltaY * (e.ctrlKey ? PINCH_RATE : WHEEL_RATE))));
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const centre = { x: this.width / 2, y: this.height / 2 };
    const arrow = ARROWS[e.key];
    if (arrow) this.setView(panBy(this.view, arrow[0] * KEY_PAN, arrow[1] * KEY_PAN));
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
  }
}
