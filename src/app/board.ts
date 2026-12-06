/**
 * The board: a canvas that pans and zooms, with a grid, the placed parts and the wires between
 * their ports. A part is selected, dragged, moved and removed here, and a wire is drawn from one
 * port to another, selected and removed, by pointer or keyboard; every change goes out through the
 * host, which owns the run. Bodies come from one routine and know no part's kind. It redraws only
 * when something it shows changes.
 */
import type { PartRow } from '../engine/part';
import type { LineReading, TankReading } from '../engine/readings';
import { drawBody, drawPorts, readTheme, type PortState, type Theme } from './body';
import { Flights, type Flying } from './flights';
import {
  CELL,
  PART,
  distanceToPath,
  fitView,
  homeView,
  nearestPort,
  panBy,
  partAt,
  pointAlong,
  portPoints,
  reveal,
  route,
  snap,
  toWorld,
  zoomAt,
  type Inset,
  type Point,
  type PortPoint,
  type Rect,
  type View,
} from './geometry';
import { drawItemGauge, drawStrike } from './gauge';
import { drawItem, drawLabel } from './glyph';
import { ITEM, gaugeOf, gaveUp, itemAt, layItems, type Spot } from './items';
import { drawWire } from './wire';
import { reachable, type PortRef, type WireInfo } from './wiring';

export interface BoardPart {
  readonly id: number;
  readonly kind: string;
  readonly x: number;
  readonly y: number;
}

/** A part or a wire is selected, never both. */
export type Selection = { readonly part: number } | { readonly wire: number };

/** What the board needs from the page: the parts and wires placed, their rows, and the ways to change them. */
export interface BoardHost {
  /** Every part in the order it was placed. */
  parts(): Iterable<BoardPart>;
  part(id: number): BoardPart | undefined;
  row(kind: string): PartRow | undefined;
  /** Every wire in the order it was drawn. */
  wires(): Iterable<WireInfo>;
  move(id: number, x: number, y: number): void;
  remove(id: number): void;
  /** Joins an output to an input of the same type. */
  join(from: PortRef, to: PortRef): void;
  unwire(id: number): void;
  /** The selection changed. */
  selected(selection: Selection | null): void;
  /** Screen pixels at the canvas's edges that a panel covers. */
  cover(): Inset;
  /** Every line of items on the board, each with its oldest `limit` items. */
  lines(limit: number): LineReading[];
  /** What a placed part's tank holds, or null when the part has no tank. */
  tank(part: number): TankReading | null;
  /** What an item's tank holds, or null when no part has filled it. */
  itemTank(item: number): TankReading | null;
  /** The item the player points at or has chosen changed, or no item is any more. */
  pointed(at: Pointed | null): void;
}

/** The item a player is looking at, and where its glyph sits on the canvas in screen pixels. */
export interface Pointed {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Chosen with the keyboard, not by pointing. */
  readonly key: boolean;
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
/** A press this close to a port, in world pixels or this many screen pixels (the larger), takes hold of the port. */
const PORT_REACH = { world: 12, screen: 16 };
/** A press this close to a wire, in screen pixels, selects it. */
const WIRE_REACH = 6;
/** World pixels kept around the parts when the board frames them: items queue to the left of a part and pile to the right of it. */
const FRAME = { left: 120, right: 200 };
/** Screen pixels kept between the framed parts and the edge of the canvas. */
const FRAME_MARGIN = 16;

/** Port names are written at this zoom and above, and always on the selected part. */
const LABEL_ZOOM = 0.7;
const NO_STATES: ReadonlyMap<string, PortState> = new Map();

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

interface PortAt extends PortPoint {
  readonly part: number;
}

/** A wire being drawn from `origin`, in either direction, to wherever the pointer lets go. */
interface Pull {
  readonly pointer: number;
  readonly origin: PortAt;
  /** Every port the wire could join. */
  readonly open: readonly PortRef[];
  at: Point;
  /** The pointer has gone far enough to mean a wire, not a click on the part. */
  moved: boolean;
  /** Where the press began, in screen pixels. */
  readonly began: Point;
}

export class Board {
  view: View = homeView(0, 0);
  private readonly ctx: CanvasRenderingContext2D;
  private readonly pointers = new Map<number, Point>();
  private gridColor: string;
  private theme: Theme;
  private selection: Selection | null = null;
  private drag: Drag | null = null;
  private pull: Pull | null = null;
  /** A port the page points at, for example the target picked in the inspector. */
  private aimed: PortRef | null = null;
  /** A press on empty board that has not moved: released where it began, it clears the selection. */
  private tap: { pointer: number; at: Point; wire: number | null } | null = null;
  private width = 0;
  private height = 0;
  private dpr = 1;
  private frame = 0;
  /** Where each item is drawn now, as of the last draw. */
  private spots: Spot[] = [];
  private readonly flights = new Flights();
  /** The item the player points at or has chosen. */
  private looking: { id: number; key: boolean } | null = null;
  private told = '';
  /** The view frames every part, and follows the canvas when it resizes, until the player moves it. */
  private framed = false;
  /** A touch that began on an item, or none: lifted without moving, it picks the item. */
  private touch: { pointer: number; at: Point; item: number | null } | null = null;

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
    // The stylesheet may not have applied yet when this runs: read the colors and type face again once the page and its fonts are in.
    window.addEventListener('load', () => this.retheme(), { once: true });
    void document.fonts?.ready.then(() => this.retheme());
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.cancel(e));
    canvas.addEventListener('pointerleave', e => {
      canvas.classList.remove('over-part', 'over-port', 'over-wire', 'over-item');
      if (e.pointerType !== 'touch' && this.looking && !this.looking.key) this.look(null, false);
    });
    canvas.addEventListener('wheel', e => this.wheel(e), { passive: false });
    canvas.addEventListener('keydown', e => this.key(e));
    this.resize();
  }

  private retheme(): void {
    this.theme = readTheme(this.canvas);
    this.gridColor = this.theme.focus;
    this.schedule();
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
    if (this.framed) this.view = this.framing();
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.draw();
  }

  private setView(view: View): void {
    this.view = view;
    this.framed = false;
    this.schedule();
  }

  /** The view that shows every part with room for the items beside it. */
  private framing(): View {
    const rects = [...this.host.parts()].map(p => ({ x: p.x - FRAME.left, y: p.y, w: PART.w + FRAME.left + FRAME.right, h: PART.h }));
    return fitView(rects, this.width, this.height, FRAME_MARGIN);
  }

  /** Frame every part, and keep them framed as the canvas resizes until the player pans or zooms. */
  fit(): void {
    this.framed = true;
    this.view = this.framing();
    this.schedule();
  }

  /** Show these items travelling down their wires. */
  fly(arrivals: readonly Flying[]): void {
    if (arrivals.length === 0) return;
    this.flights.launch(arrivals, performance.now());
    this.schedule();
  }

  private schedule(): void {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  get selected(): Selection | null {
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

  private look(id: number | null, key: boolean): void {
    const was = this.looking;
    if (id === null ? was === null : was?.id === id && was.key === key) return;
    this.looking = id === null ? null : { id, key };
    this.schedule();
  }

  /** Choose the next drawn item with the keyboard, in the order they are drawn, and show it. */
  private lookNext(step: 1 | -1): void {
    const spots = this.spots;
    if (spots.length === 0) return;
    const was = this.looking ? spots.findIndex(s => s.id === this.looking!.id) : -1;
    const at = was < 0 ? (step > 0 ? 0 : spots.length - 1) : (was + step + spots.length) % spots.length;
    const spot = spots[at]!;
    this.look(spot.id, true);
    const view = reveal(this.view, { x: spot.x - ITEM.size, y: spot.y - ITEM.size, w: 2 * ITEM.size, h: 2 * ITEM.size }, this.width, this.height, this.host.cover(), REVEAL_MARGIN);
    if (view.x !== this.view.x || view.y !== this.view.y) this.setView(view);
  }

  /** How near, in world pixels, a pointer must be to an item to point at it. */
  private itemReach(): number {
    return Math.max(ITEM.reach, (2 * ITEM.reach) / this.view.k);
  }

  /** Tell the page where the item being looked at is now, when that changed. An item gone from the board is let go. */
  private report(flying: ReadonlySet<number>): void {
    const look = this.looking;
    const spot = look ? this.spots.find(s => s.id === look.id) : undefined;
    if (look && !spot && !flying.has(look.id)) this.looking = null;
    const at: Pointed | null = look && spot ? { id: spot.id, x: (spot.x - this.view.x) * this.view.k, y: (spot.y - this.view.y) * this.view.k, key: look.key } : null;
    const told = at ? `${at.id}:${Math.round(at.x)}:${Math.round(at.y)}:${at.key}` : '';
    if (told === this.told) return;
    this.told = told;
    this.host.pointed(at);
  }

  select(id: number | null, bring = false): void {
    this.selection = id === null ? null : { part: id };
    this.host.selected(this.selection);
    if (id !== null && bring) this.bring(id);
    this.schedule();
  }

  selectWire(id: number): void {
    this.selection = { wire: id };
    this.host.selected(this.selection);
    this.schedule();
  }

  /** Mark one port, or none, as the one about to be wired. */
  aim(port: PortRef | null): void {
    this.aimed = port;
    this.schedule();
  }

  private get selectedPart(): number | null {
    return this.selection && 'part' in this.selection ? this.selection.part : null;
  }

  /** Every part's body where it is drawn now: a dragged part is where the pointer has it. */
  private bodies(): Map<number, Rect> {
    const out = new Map<number, Rect>();
    const drag = this.drag;
    for (const part of this.host.parts()) {
      const at = drag && drag.id === part.id ? drag : part;
      out.set(part.id, { x: at.x, y: at.y, w: PART.w, h: PART.h });
    }
    return out;
  }

  /** Every port of every part, where it is drawn now. */
  private ports(bodies: ReadonlyMap<number, Rect>): PortAt[] {
    const out: PortAt[] = [];
    for (const part of this.host.parts()) {
      const body = bodies.get(part.id);
      const row = this.host.row(part.kind);
      if (!body || !row) continue;
      for (const port of portPoints(body, row.ports)) out.push({ ...port, part: part.id });
    }
    return out;
  }

  /** The corners of a wire between the ports it joins, or null when a part it joins is not on the board. */
  private path(wire: WireInfo, bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): Point[] | null {
    const from = ports.find(p => p.part === wire.from && p.name === wire.fromPort && p.dir === 'out');
    const to = ports.find(p => p.part === wire.to && p.name === wire.toPort && p.dir === 'in');
    return from && to ? route(from, to, [...bodies.values()]) : null;
  }

  private reach(): number {
    return Math.max(PORT_REACH.world, PORT_REACH.screen / this.view.k);
  }

  /** The wire nearest a world point within reach, or null. */
  private wireAt(world: Point, bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): number | null {
    let best: number | null = null;
    let far = WIRE_REACH / this.view.k;
    for (const wire of this.host.wires()) {
      const path = this.path(wire, bodies, ports);
      const d = path ? distanceToPath(path, world) : Infinity;
      if (d <= far) {
        best = wire.id;
        far = d;
      }
    }
    return best;
  }

  /** What a pulled wire would join if let go now: the nearest open port, else the first open port of the part under the pointer. */
  private pullTarget(pull: Pull, bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): PortAt | null {
    const open = ports.filter(p => pull.open.some(o => o.part === p.part && o.port === p.name));
    const near = nearestPort(open, pull.at, this.reach());
    if (near) return near;
    const hit = partAt([...bodies].map(([id, body]) => ({ id, x: body.x, y: body.y })), pull.at);
    return hit === null ? null : (open.find(p => p.part === hit) ?? null);
  }

  private endPull(): void {
    if (!this.pull) return;
    this.pull = null;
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
    this.pull = null;
    if (!first) {
      this.schedule();
      return;
    }
    const world = toWorld(this.view, at);
    const bodies = this.bodies();
    const ports = this.ports(bodies);
    if (e.pointerType === 'touch') {
      const hit = itemAt(this.spots, world, this.itemReach());
      this.touch = { pointer: e.pointerId, at, item: hit?.id ?? null };
    }
    const port = nearestPort(ports, world, this.reach());
    if (port) {
      const open = reachable(this.host.parts(), kind => this.host.row(kind), this.host.wires(), { part: port.part, port: port.name, dir: port.dir, carries: port.carries });
      this.pull = { pointer: e.pointerId, origin: port, open, at: world, moved: false, began: at };
      this.schedule();
      return;
    }
    const hit = partAt(this.host.parts(), world);
    const part = hit === null ? undefined : this.host.part(hit);
    if (part) {
      this.drag = { id: part.id, pointer: e.pointerId, dx: world.x - part.x, dy: world.y - part.y, x: part.x, y: part.y };
      this.select(part.id);
    } else {
      this.tap = { pointer: e.pointerId, at, wire: this.wireAt(world, bodies, ports) };
    }
  }

  private move(e: PointerEvent): void {
    const before = this.pointers.get(e.pointerId);
    const now = this.screen(e);
    if (!before) {
      const world = toWorld(this.view, now);
      const bodies = this.bodies();
      const ports = this.ports(bodies);
      const item = itemAt(this.spots, world, this.itemReach());
      const overPort = item === null && nearestPort(ports, world, this.reach()) !== null;
      const overPart = item === null && partAt(this.host.parts(), world) !== null;
      this.canvas.classList.toggle('over-item', item !== null);
      this.canvas.classList.toggle('over-port', overPort);
      this.canvas.classList.toggle('over-part', overPart && !overPort);
      this.canvas.classList.toggle('over-wire', item === null && !overPort && !overPart && this.wireAt(world, bodies, ports) !== null);
      if (item) this.look(item.id, false);
      else if (this.looking && !this.looking.key) this.look(null, false);
      return;
    }
    const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
    this.pointers.set(e.pointerId, now);
    if (this.tap && Math.hypot(now.x - this.tap.at.x, now.y - this.tap.at.y) > TAP_SLOP) this.tap = null;
    const pull = this.pull;
    if (pull && pull.pointer === e.pointerId) {
      pull.at = toWorld(this.view, now);
      if (Math.hypot(now.x - pull.began.x, now.y - pull.began.y) > TAP_SLOP) pull.moved = true;
      this.schedule();
      return;
    }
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
    const touch = this.touch;
    if (touch && touch.pointer === e.pointerId) {
      this.touch = null;
      const end = this.screen(e);
      if (Math.hypot(end.x - touch.at.x, end.y - touch.at.y) <= TAP_SLOP) this.look(touch.item, false);
    }
    const pull = this.pull;
    if (pull && pull.pointer === e.pointerId) {
      this.pull = null;
      this.schedule();
      if (!pull.moved) {
        this.select(pull.origin.part);
        return;
      }
      const bodies = this.bodies();
      const target = this.pullTarget(pull, bodies, this.ports(bodies));
      if (target) {
        const origin = { part: pull.origin.part, port: pull.origin.name };
        const other = { part: target.part, port: target.name };
        if (pull.origin.dir === 'out') this.host.join(origin, other);
        else this.host.join(other, origin);
      }
      return;
    }
    const drag = this.drag;
    if (drag && drag.pointer === e.pointerId) {
      this.drag = null;
      const part = this.host.part(drag.id);
      if (part && (part.x !== drag.x || part.y !== drag.y)) this.host.move(drag.id, drag.x, drag.y);
      this.schedule();
    }
    if (this.tap && this.tap.pointer === e.pointerId) {
      const wire = this.tap.wire;
      this.tap = null;
      if (wire === null) this.select(null);
      else this.selectWire(wire);
    }
  }

  /** The system took the pointer back: a drag or a wire being pulled ends where it began and nothing is selected or changed. */
  private cancel(e: PointerEvent): void {
    this.pointers.delete(e.pointerId);
    this.touch = null;
    this.drag = null;
    this.tap = null;
    this.pull = null;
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
    const selectedPart = this.selectedPart;
    const part = selectedPart === null ? undefined : this.host.part(selectedPart);
    if (arrow && part && !e.shiftKey) {
      this.host.move(part.id, part.x + arrow[0] * CELL, part.y + arrow[1] * CELL);
      this.bring(part.id);
      this.schedule();
    } else if (arrow) this.setView(panBy(this.view, -arrow[0] * KEY_PAN, -arrow[1] * KEY_PAN));
    else if (e.key === 'n' || e.key === 'N') {
      const ids = [...this.host.parts()].map(p => p.id);
      if (ids.length === 0) return;
      const at = selectedPart === null ? -1 : ids.indexOf(selectedPart);
      const step = e.shiftKey ? -1 : 1;
      const next = at < 0 ? (step > 0 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length;
      this.select(ids[next]!, true);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && part) {
      this.host.remove(part.id);
      this.select(null);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection && 'wire' in this.selection) this.host.unwire(this.selection.wire);
    else if (e.key === 'Escape' && this.pull) this.endPull();
    else if (e.key === 'Escape' && this.looking !== null) this.look(null, false);
    else if (e.key === 'Escape' && this.selection !== null) this.select(null);
    else if (e.key === 'i' || e.key === 'I') this.lookNext(e.shiftKey ? -1 : 1);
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
    const bodies = this.bodies();
    const ports = this.ports(bodies);
    this.drawWires(bodies, ports);
    this.drawParts(far, this.portStates(bodies, ports));
    this.drawItems(bodies, ports);
    this.drawPull(bodies, ports);
  }

  /** How each port looks: those a wire being pulled could join, and the one it would join. */
  private portStates(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): Map<number, Map<string, PortState>> {
    const states = new Map<number, Map<string, PortState>>();
    const mark = (ref: PortRef, state: PortState) => {
      const part = states.get(ref.part) ?? new Map<string, PortState>();
      part.set(ref.port, state);
      states.set(ref.part, part);
    };
    const pull = this.pull;
    if (pull?.moved) {
      for (const ref of pull.open) mark(ref, 'open');
      mark({ part: pull.origin.part, port: pull.origin.name }, 'aim');
      const target = this.pullTarget(pull, bodies, ports);
      if (target) mark({ part: target.part, port: target.name }, 'aim');
    }
    if (this.aimed) mark(this.aimed, 'aim');
    return states;
  }

  private drawWires(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): void {
    const chosen = this.selection && 'wire' in this.selection ? this.selection.wire : null;
    for (const wire of this.host.wires()) {
      const path = this.path(wire, bodies, ports);
      if (path) drawWire(this.ctx, path, wire.carries, wire.id === chosen, this.theme, this.view.k);
    }
  }

  /** Every item where it is, the counts beside the lines, and the items still travelling down their wires. */
  private drawItems(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): void {
    const { k } = this.view;
    const laid = layItems(this.host.lines(ITEM.max), bodies, ports);
    const flying = this.flights.active(performance.now());
    const wires = new Map([...this.host.wires()].map(w => [w.id, w]));
    const where = new Map(laid.spots.map(s => [s.id, s]));
    // An item is on its wire until it lands; one that has already moved on from the queue it flew to is shown where it is.
    const flights = flying.filter(f => {
      const spot = where.get(f.item);
      const to = wires.get(f.wire)?.to;
      return to !== undefined && (!spot || (spot.place === 'queued' && spot.part === to));
    });
    const away = new Set(flights.map(f => f.item));
    this.spots = laid.spots.filter(s => !away.has(s.id));
    for (const label of laid.labels) drawLabel(this.ctx, label, this.theme, k);
    for (const s of this.spots) {
      drawItem(this.ctx, s.x, s.y, s.type, s.place === 'in work', this.looking?.id === s.id, this.theme, k);
      const fill = gaugeOf(s, this.host.itemTank(s.id));
      if (fill !== null) drawItemGauge(this.ctx, s.x, s.y, fill, this.theme, k);
      if (gaveUp(s)) drawStrike(this.ctx, s.x, s.y, this.theme, k);
    }
    for (const f of flights) {
      const wire = wires.get(f.wire);
      const path = wire && this.path(wire, bodies, ports);
      if (!path) continue;
      const at = pointAlong(path, f.progress);
      drawItem(this.ctx, at.x, at.y, f.type, false, this.looking?.id === f.item, this.theme, k);
    }
    if (flying.length > 0) this.schedule();
    this.report(away);
  }

  /** The wire being pulled, ending on the port it would join or else on the pointer. */
  private drawPull(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): void {
    const pull = this.pull;
    if (!pull?.moved) return;
    const target = this.pullTarget(pull, bodies, ports);
    const end: Point = target ?? pull.at;
    const [from, to] = pull.origin.dir === 'out' ? [pull.origin, end] : [end, pull.origin];
    drawWire(this.ctx, route(from, to, [...bodies.values()]), pull.origin.carries, true, this.theme, this.view.k);
  }

  /** Every part in placement order, the one being dragged last and where it is dragged to. */
  private drawParts(far: Point, states: ReadonlyMap<number, ReadonlyMap<string, PortState>>): void {
    const { x, y, k } = this.view;
    const drag = this.drag;
    const body = (kind: string, px: number, py: number, id: number) => {
      const row = this.host.row(kind);
      // Port names reach past the body, so a part just off screen still draws.
      if (!row || px > far.x + PART.w || py > far.y || px + 2 * PART.w < x || py + PART.h < y) return;
      const selected = id === this.selectedPart;
      drawBody(this.ctx, px, py, id, row, selected, this.host.tank(id), this.theme, k);
      drawPorts(this.ctx, { x: px, y: py }, row, states.get(id) ?? NO_STATES, selected || k >= LABEL_ZOOM, this.theme, k);
    };
    for (const part of this.host.parts()) if (!drag || drag.id !== part.id) body(part.kind, part.x, part.y, part.id);
    const dragged = drag && this.host.part(drag.id);
    if (drag && dragged) body(dragged.kind, drag.x, drag.y, drag.id);
  }
}
