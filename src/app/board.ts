/**
 * The board: a canvas that pans and zooms, with a grid, the placed parts and the wires between
 * their ports. A part is picked up from the rail and placed here, where the pointer or the keyboard
 * puts its ghost, and is selected, dragged, moved and removed here, and a wire is drawn from one
 * port to another, selected and removed, by pointer or keyboard; every change goes out through the
 * host, which owns the run. A part is never placed or moved over another, nor nearer one than the room a wire
 * needs between them (`ROOM`), wired to it or not: the ghost there shows an outline and the word taken or too close, or
 * no room where the edge of what the canvas shows pulls it in from a spot with room to one without. A part wires
 * itself only the way work flows, from the tile beside it on its left and into the tile beside it on its right, in one row
 * (see `hookup`), and settles with room from the parts it wires to, on a spot that keeps its room from every tile,
 * and one placed at the edge of what the canvas shows lands far enough in that the stubs of its wires and the wires round it
 * show (`partRoom`); one dragged toward that edge stops where they still show, and an arrow key moves the selected part a
 * cell by the same rule and never moves the view. A drag, an arrow key or a pulled wire that changes nothing says why. At that edge a port's name is written over
 * its body, and a line of items draws only what fits inside, its count with it. One picked up with the keyboard
 * starts beside the last part placed, or near the middle of the view, on a spot that keeps that room from every tile. Placing lets go of
 * the part; with Shift held it stays in hand for another. While a part is held a second finger makes the press a pinch, which pans
 * and zooms the board and places nothing. A click on a tile selects it; a drag moves it and
 * selects nothing. A click on a wire selects the wire whose path is nearest the pointer, of equals the one drawn on top, and
 * the selected wire is drawn over the rest, marked at both ends, so Delete takes away the wire the player sees.
 * Selecting never moves the view. Wires never cross a tile, and port names and counts are written
 * last, on plates, so no wire or item covers one. Bodies come from one routine and know no part's
 * kind. It redraws only when something it shows changes.
 */
import type { PartRow } from '../engine/part';
import type { CaughtConflict, ContextReading, ControlReading, LineReading, StateReading, TankReading, ToolsReading } from '../engine/readings';
import { askingWord, toolsWord } from './backlog';
import { NO_MARKS, drawBody, drawPortNames, drawPorts, readTheme, type PortState, type Theme } from './body';
import { tileLine } from './control';
import { Flights, type Flying } from './flights';
import {
  CELL,
  PART,
  covering,
  crowding,
  dragStop,
  fitView,
  homeView,
  inward,
  moveEnd,
  nearestPath,
  nearestPort,
  panBy,
  partAt,
  partRoom,
  pointAlong,
  portPoints,
  reveal,
  roomRect,
  route,
  shownSpan,
  snap,
  squeezed,
  toWorld,
  zoomAt,
  type Inset,
  type Point,
  type PortPoint,
  type Rect,
  type Room,
  type Span,
  type View,
} from './geometry';
import { drawItemGauge, drawStrike } from './gauge';
import { drawItem, drawLabel, drawPlanBar, type Ring } from './glyph';
import { ITEM, gaugeOf, gaveUp, itemAt, layItems, type Label, type Spot } from './items';
import { piecesOf, planBars, planOf } from './plans';
import { CLOSE, EDGE, NO_PORT, SAME_WAY, STAYED, TAKEN, ZOOM } from './refusal';
import { drawSignalValue, drawWire, drawWireEnds } from './wire';
import { drawOrder, fullWires, hookup, reachable, settle, startSpot, type Hookup, type PortRef, type WireInfo } from './wiring';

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
  /** What a placed part is doing, or null when no such part is placed. */
  state(part: number): StateReading | null;
  /** How full a placed worker's context is against its ceiling, or null when no sensor reports the codebase or the part carries none. */
  context(part: number): ContextReading | null;
  /** What a worker is plugged into through its `tools` input and how many of its items wait on answers, or null when it has neither. */
  tools(part: number): ToolsReading | null;
  /** The signals that steer a placed part, or null when no such part is placed. */
  control(part: number): ControlReading | null;
  /** What a part is called on screen. */
  name(part: number): string;
  /** The number a signal wire carries, written with its unit, or null for a wire that carries none. */
  signal(wire: number): string | null;
  /** What an item's tank holds, or null when no part has filled it. */
  itemTank(item: number): TankReading | null;
  /** The item the player points at or has chosen changed, or no item is any more. */
  pointed(at: Pointed | null): void;
  /**
   * Places a part of `kind` with its top-left corner at (x, y), and draws each of `links`; `held` says the part
   * stays in hand for another. True when the run took the part; when it refuses the part, the host says why and the board
   * lets go of it.
   */
  place(kind: string, x: number, y: number, links: readonly Hookup[], held: boolean): boolean;
  /** The board turned a placement, a move, a zoom or a wire down for a reason of its own: a place another tile covers, a move the edge stops, a zoom at its limit, two ports that face the same way, a wire let go on no port. */
  refuse(action: 'place' | 'move' | 'zoom' | 'wire', reason: string): void;
  /** The ghost was let go without placing it. */
  putBack(kind: string): void;
}

/** The item a player is looking at, and where its glyph sits on the canvas in screen pixels. */
export interface Pointed {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  /** Chosen with the keyboard, not by pointing. */
  readonly key: boolean;
}

/** How the clock runs: whether it does, and whether the player asked for no motion, which keeps items from riding their wires. */
export interface Pace {
  readonly running: boolean;
  readonly reduced: boolean;
}

/** Wheel zoom per pixel of delta, and the larger rate a trackpad pinch reports with ctrlKey. */
const WHEEL_RATE = 0.0015;
const PINCH_RATE = 0.01;
/** Screen pixels one arrow key press pans. */
const KEY_PAN = 48;
/** Scale factor of one `+` or `-` key press. */
const KEY_ZOOM = 1.25;
/** The dot grid: a dot at every cell corner, every `major` cells a larger and brighter one. Dots are squares `dot` and `majorDot` screen pixels across. */
const GRID = { major: 5, dot: 1.5, majorDot: 2.5, alpha: 0.2, majorAlpha: 0.4 } as const;
/** A frame after a longer wait than this counts as this long, so items never jump. */
const MAX_STEP_SECONDS = 0.25;
/** Screen pixels a press may move and still be a click. */
const TAP_SLOP = 4;
/** Screen pixels kept between a revealed part and the edge of what is visible. */
const REVEAL_MARGIN = 24;
/** A press this close to a port, in world pixels or this many screen pixels (the larger), takes hold of the port. */
const PORT_REACH = { world: 12, screen: 16 };
/** A press this close to a wire, in screen pixels, selects it. */
const WIRE_REACH = 6;
/** Screen pixels kept between the framed parts and the edge of the canvas. */
const FRAME_MARGIN = 16;
/** How solid the ghost of a part in hand is drawn. */
const GHOST_ALPHA = 0.55;

/** The word a ghost carries where it may not be placed, by the reason: over a place another tile covers, nearer one than the room a tile keeps, or pulled in there by the edge. */
const BLOCKED_WORDS: Readonly<Record<string, string>> = { [TAKEN]: 'taken', [CLOSE]: 'too close', [EDGE]: 'no room' };
/** How long a conflict flashes on a tile, in milliseconds of the wall clock. */
const FLASH_MS = 1200;
const NO_STATES: ReadonlyMap<string, PortState> = new Map();
const NO_LIT: ReadonlySet<string> = new Set();
const NO_LINKS: readonly Hookup[] = [];
/** No room round a body: a part whose row is gone. */
const NO_ROOM: Room = { left: 0, right: 0, top: 0, bottom: 0 };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Drag {
  readonly id: number;
  readonly pointer: number;
  /** Where inside the body the pointer took hold. */
  readonly dx: number;
  readonly dy: number;
  /** Where the press began, in screen pixels. */
  readonly began: Point;
  /** The pointer has gone far enough to mean a move, not a click on the tile. */
  moved: boolean;
  /** Where the pointer asks the part to go, on the grid; `x` and `y` are where it is drawn, stopped at the edge. */
  want: Point;
  x: number;
  y: number;
}

interface PortAt extends PortPoint {
  readonly part: number;
}

/** How a part is picked up from the rail: with the keyboard, with a click on its entry, or by dragging it off the entry with this pointer. */
export type Grip = 'key' | 'click' | { readonly drag: number };

/** A part picked up and not yet placed: a ghost that follows the pointer or the arrow keys. */
interface Carry {
  readonly kind: string;
  /** The ghost's top-left corner, on the grid; null until the pointer or the keyboard has put it somewhere. */
  at: Point | null;
  /** The pointer dragging it off the rail, or null; a part kept in hand with Shift is carried as one clicked from the rail is. */
  drag: number | null;
  /** The pointer pressed on the board, which places the ghost when it lifts, or null. */
  press: number | null;
  /** The pointer last moved the ghost, so leaving the canvas hides it. */
  pointed: boolean;
}

/** Where the part in hand would be placed: its top-left corner, why it may not stand there (null when it may), and the wires it would draw there. */
interface Landing {
  readonly at: Point;
  readonly blocked: string | null;
  readonly links: readonly Hookup[];
}

/** A drawn part whose port names may be written once everything else is drawn: every one while `named`, else those `state` marks. */
interface Named {
  readonly id: number;
  readonly at: Point;
  readonly row: PartRow;
  readonly state: ReadonlyMap<string, PortState>;
  readonly named: boolean;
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
  /** The wall-clock time each part's flash ends, by part id: a gate caught a conflict there. */
  private readonly flashes = new Map<number, number>();
  private flashEnd: ReturnType<typeof setTimeout> | undefined;
  /** A touch that began on an item, or none: lifted without moving, it picks the item. */
  private touch: { pointer: number; at: Point; item: number | null } | null = null;
  private carry: Carry | null = null;
  private pace: Pace = { running: false, reduced: false };
  /** The part the mouse or pen is over, whose port names are written; null under touch, while pressed and off the canvas. */
  private hover: number | null = null;
  /** Wall milliseconds the clock has run while it ran. Flights are timed by it, so a paused board holds its items where they are. */
  private flow = 0;
  private drawnAt = 0;
  /** The numbers signal wires carry this frame, with the midpoints they sit at. */
  private plates: { at: Point; shown: string }[] = [];
  /** The last frame moved something, so the next one measures its time from that frame. */
  private animating = false;
  /** Where every body sat, as one string, for each map of bodies already asked: a wire is routed again only when one moved. */
  private readonly shapes = new WeakMap<ReadonlyMap<number, Rect>, string>();
  /** The wires routed for the bodies where they sat, by their ends. */
  private routed: { shape: string; paths: Map<string, Point[]> } = { shape: '', paths: new Map() };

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
      this.hoverOn(null);
      const carry = this.carry;
      if (carry?.pointed && carry.drag === null && carry.press === null && e.pointerType !== 'touch') {
        carry.at = null;
        this.schedule();
      }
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

  /** The view that shows every part with the stubs of its wires and the wires round it. */
  private framing(): View {
    const rects = [...this.host.parts()].map(p => {
      const row = this.host.row(p.kind);
      return roomRect(p, row ? partRoom(row.ports) : NO_ROOM);
    });
    return fitView(rects, this.width, this.height, FRAME_MARGIN);
  }

  /** Frame every part, and keep them framed as the canvas resizes until the player pans or zooms. */
  fit(): void {
    this.framed = true;
    this.view = this.framing();
    this.schedule();
  }

  /** Show these items travelling down their wires; under reduced motion they land without riding. */
  fly(arrivals: readonly Flying[]): void {
    if (arrivals.length === 0 || this.pace.reduced) return;
    this.flights.launch(arrivals, this.flow);
    this.schedule();
  }

  /** Flash the tile of each part that caught one of these conflicts, once. */
  conflicts(caught: readonly CaughtConflict[]): void {
    if (caught.length === 0) return;
    const until = performance.now() + FLASH_MS;
    for (const { part } of caught) this.flashes.set(part, until);
    this.schedule();
    // The flash ends without anything else drawing: draw once more when it is over.
    clearTimeout(this.flashEnd);
    this.flashEnd = setTimeout(() => this.schedule(), FLASH_MS + 20);
  }

  /** The clock started, stopped or changed speed, or the motion setting changed. */
  setPace(pace: Pace): void {
    this.pace = pace;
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

  /** The kind of the part picked up and not yet placed, or null. */
  get carrying(): string | null {
    return this.carry?.kind ?? null;
  }

  /** The pointer is now over this part, or over none: its port names are written while it is. */
  private hoverOn(part: number | null): void {
    if (part === this.hover) return;
    this.hover = part;
    this.schedule();
  }

  /** The world point at the middle of the canvas. */
  private centre(): Point {
    return toWorld(this.view, { x: this.width / 2, y: this.height / 2 });
  }

  /** The grid spot whose body is centred nearest a world point. */
  private ghostAt(world: Point): Point {
    return { x: snap(world.x - PART.w / 2), y: snap(world.y - PART.h / 2) };
  }

  /** Whether a pointer event is over the canvas, wherever it was captured. */
  private within(e: PointerEvent): boolean {
    const r = this.canvas.getBoundingClientRect();
    return e.clientX >= r.left && e.clientX < r.right && e.clientY >= r.top && e.clientY < r.bottom;
  }

  /**
   * Pick a part up from the rail. A ghost of it shows where it would go; a click on the board, or
   * Enter, places it there, and Escape puts it back. Picked up with the keyboard it starts beside the last part
   * placed, or near the middle of the view, on a spot that keeps its room from every tile (see `startAt`), and the arrow
   * keys move it a cell; dragged off the rail it follows the pointer until the pointer lets go, and is
   * placed if that is over the board.
   */
  pickUp(kind: string, grip: Grip): void {
    const row = this.host.row(kind);
    if (!row) return;
    this.endCarry();
    if (this.selection) this.select(null);
    this.hoverOn(null);
    const drag = typeof grip === 'object' ? grip.drag : null;
    this.carry = { kind, at: grip === 'key' ? this.startAt(row) : null, drag, press: null, pointed: false };
    this.canvas.classList.add('placing');
    if (drag !== null) {
      window.addEventListener('pointermove', this.dragged);
      window.addEventListener('pointerup', this.released);
      window.addEventListener('pointercancel', this.released);
    }
    if (grip === 'key') this.canvas.focus();
    this.schedule();
  }

  /** Let go of the part picked up, placing nothing. */
  putBack(): void {
    const carry = this.endCarry();
    if (carry) this.host.putBack(carry.kind);
  }

  private endCarry(): Carry | null {
    const carry = this.carry;
    if (!carry) return null;
    this.carry = null;
    this.canvas.classList.remove('placing');
    window.removeEventListener('pointermove', this.dragged);
    window.removeEventListener('pointerup', this.released);
    window.removeEventListener('pointercancel', this.released);
    this.schedule();
    return carry;
  }

  /**
   * Where a part picked up with the keyboard starts (see `startSpot`): near the last part placed while that is in view, else near
   * the middle of the view, with the view moved the least that shows it and the room round it.
   */
  private startAt(row: PartRow): Point {
    const room = partRoom(row.ports);
    const cover = this.host.cover();
    const parts = [...this.host.parts()];
    const last = parts[parts.length - 1];
    const seen = last && this.screenRect(last.id);
    const near = last && seen && seen.x >= 0 && seen.y >= 0 && seen.x + seen.w <= this.width && seen.y + seen.h <= this.height ? { x: last.x, y: last.y } : this.ghostAt(this.centre());
    const pan = (spot: Point) => {
      if (this.shows(spot, room, cover)) return 0;
      const view = reveal(this.view, roomRect(spot, room), this.width, this.height, cover, 0);
      return Math.abs(view.x - this.view.x) + Math.abs(view.y - this.view.y);
    };
    const at = startSpot(near, parts, pan) ?? near;
    if (!this.shows(at, room, cover)) this.keepInView(at, room);
    return at;
  }

  /** Place the part in hand where its ghost is, as Enter on the board does; `keep` keeps one in hand. Nothing while the ghost is nowhere. */
  place(keep: boolean): void {
    if (this.carry?.at) this.drop(keep);
  }

  /**
   * Place the part in hand where it would land (see `landing`). The part is let go, also when the run refuses it (the host
   * says why), unless `keep` asks for it to stay in hand for another and the run took it. Over a place another tile covers,
   * or nearer one than the room a tile keeps, nothing is placed, the board says why, and the part stays in hand.
   */
  private drop(keep: boolean): 'nowhere' | 'blocked' | 'kept' | 'placed' {
    const carry = this.carry;
    const land = this.landing();
    if (!carry || !land) return 'nowhere';
    if (land.blocked !== null) {
      this.host.refuse('place', land.blocked);
      return 'blocked';
    }
    if (this.host.place(carry.kind, land.at.x, land.at.y, land.links, keep) && keep) {
      this.schedule();
      return 'kept';
    }
    this.endCarry();
    return 'placed';
  }

  /** Why a tile may not stand at `at`: another tile covers the place, or is nearer it than the room a tile keeps (see `crowding`); null when it may. `except` is a part being moved. */
  private blocked(at: Point, except?: number): string | null {
    if (covering(this.host.parts(), at, except) !== null) return TAKEN;
    return crowding(this.host.parts(), at, except) !== null ? CLOSE : null;
  }

  /** Why a placed part may not move from `from` to `to`, as `blocked` says; a part already nearer another than its room, as a layout may start it, may still move anywhere no tile covers. */
  private moveBlocked(id: number, from: Point, to: Point): string | null {
    const why = this.blocked(to, id);
    return why === CLOSE && crowding(this.host.parts(), from, id) !== null ? null : why;
  }

  /** Where a part dragged toward `to` stops: where the stubs of its wires and the wires round it still show (see `dragStop`). */
  private dragTo(part: BoardPart, to: Point): Point {
    const row = this.host.row(part.kind);
    return dragStop(part, to, row ? partRoom(row.ports) : NO_ROOM, this.view, this.width, this.height, this.host.cover());
  }

  /**
   * A drag let go or an arrow key moves a placed part toward `want`: it stops where its room still shows (see `moveEnd`), the
   * view never moves, and a move that changes nothing says why.
   */
  private moveTo(part: BoardPart, want: Point): void {
    const row = this.host.row(part.kind);
    const end = moveEnd(part, want, row ? partRoom(row.ports) : NO_ROOM, this.view, this.width, this.height, this.host.cover());
    if (typeof end === 'string') {
      this.host.refuse('move', STAYED[end]);
      return;
    }
    const why = this.moveBlocked(part.id, part, end);
    if (why !== null) this.host.refuse('move', why);
    else this.host.move(part.id, end.x, end.y);
  }

  /** True when a body at `spot`, with `room` round it, lies inside what the canvas shows, clear of `cover`. */
  private shows(spot: Point, room: Room, cover: Inset): boolean {
    const kept = inward(spot, room, this.view, this.width, this.height, cover);
    return kept.x === spot.x && kept.y === spot.y;
  }

  /**
   * Pan the least that shows a body at `at` with `room` round it, clear of the panels over the canvas: `REVEAL_MARGIN` from each
   * edge where that fits, and flush with the edges where it does not, so the part is never pulled in again where it lands.
   */
  private keepInView(at: Point, room: Room): void {
    const rect = roomRect(at, room);
    const cover = this.host.cover();
    const k = this.view.k;
    const roomy = rect.w * k + 2 * REVEAL_MARGIN <= this.width - cover.left - cover.right && rect.h * k + 2 * REVEAL_MARGIN <= this.height - cover.top - cover.bottom;
    const view = reveal(this.view, rect, this.width, this.height, cover, roomy ? REVEAL_MARGIN : 0);
    if (view.x !== this.view.x || view.y !== this.view.y) this.setView(view);
  }

  /**
   * Where the part in hand would land now, and the wires it would draw there, or null while it is nowhere. It is pulled in
   * from the edge of what the canvas shows until the stubs of its wires and the wires round it show, and then
   * settles with room from the parts it wires to (see `settle`) on a spot that shows the same and keeps its room from every
   * tile. Where it may not stand it draws no wire; where only the pull from the edge put it there (see `squeezed`), that is the reason.
   */
  private landing(): Landing | null {
    const carry = this.carry;
    const row = carry && this.host.row(carry.kind);
    if (!carry?.at || !row) return null;
    const room = partRoom(row.ports);
    const cover = this.host.cover();
    const parts = [...this.host.parts()];
    const wires = [...this.host.wires()];
    const rowOf = (kind: string) => this.host.row(kind);
    const pointed = inward(carry.at, room, this.view, this.width, this.height, cover);
    const at = settle(carry.kind, pointed, parts, rowOf, wires, spot => this.shows(spot, room, cover) && crowding(parts, spot) === null);
    const why = this.blocked(at);
    const blocked = why !== null && squeezed(parts, carry.at, at) ? EDGE : why;
    return { at, blocked, links: blocked === null ? hookup(carry.kind, at, parts, rowOf, wires) : NO_LINKS };
  }

  /** Put the ghost under a pointer. */
  private carryTo(e: PointerEvent): void {
    if (!this.carry) return;
    this.carry.at = this.ghostAt(toWorld(this.view, this.screen(e)));
    this.carry.pointed = true;
    this.schedule();
  }

  /** A pointer dragging a part off the rail moves: the ghost follows it over the board and is hidden off it. */
  private readonly dragged = (e: PointerEvent): void => {
    const carry = this.carry;
    if (!carry || carry.drag !== e.pointerId) return;
    if (this.within(e)) this.carryTo(e);
    else {
      carry.at = null;
      this.schedule();
    }
  };

  /** A pointer dragging a part off the rail lets go: over the board it places the part, anywhere else it puts it back. */
  private readonly released = (e: PointerEvent): void => {
    const carry = this.carry;
    if (!carry || carry.drag !== e.pointerId) return;
    if (e.type === 'pointerup' && this.within(e)) {
      this.carryTo(e);
      const done = this.drop(e.shiftKey);
      // Let go where it may not stand: nothing is placed, the board has said why, and the gesture is over.
      if (done === 'blocked') {
        this.endCarry();
        return;
      }
      // Kept with Shift: the part follows the pointer from here as one clicked from the rail does.
      if (done === 'kept') {
        carry.drag = null;
        window.removeEventListener('pointermove', this.dragged);
        window.removeEventListener('pointerup', this.released);
        window.removeEventListener('pointercancel', this.released);
        return;
      }
    }
    this.putBack();
  };

  /** A key while a part is picked up: the arrows move the ghost a cell, Enter places it (Shift and Enter keeps one in hand), Escape puts it back. True when the key was taken. */
  private carryKey(carry: Carry, e: KeyboardEvent): boolean {
    const arrow = ARROWS[e.key];
    if (arrow && !e.shiftKey) {
      const from = carry.at ?? this.ghostAt(this.centre());
      const at = { x: from.x + arrow[0] * CELL, y: from.y + arrow[1] * CELL };
      carry.at = at;
      carry.pointed = false;
      // The ghost is kept in sight with the room round it, so the keys steer it and the edge of the canvas never pulls it in.
      const row = this.host.row(carry.kind);
      this.keepInView(at, row ? partRoom(row.ports) : NO_ROOM);
      this.schedule();
      return true;
    }
    if (e.key === 'Enter') {
      // Held down, Enter repeats: only the first press places.
      if (!e.repeat) {
        carry.at ??= this.ghostAt(this.centre());
        this.place(e.shiftKey);
      }
      return true;
    }
    if (e.key === 'Escape') {
      this.putBack();
      return true;
    }
    return false;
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

  /** Select a part, or nothing. Selecting never moves the view; C brings the selected part into it. */
  select(id: number | null): void {
    this.selection = id === null ? null : { part: id };
    this.host.selected(this.selection);
    this.schedule();
  }

  /** Where a placed part's body is on the canvas, in screen pixels from its top-left corner, or null when no such part is placed. */
  screenRect(id: number): Rect | null {
    const part = this.host.part(id);
    if (!part) return null;
    const { x, y, k } = this.view;
    return { x: (part.x - x) * k, y: (part.y - y) * k, w: PART.w * k, h: PART.h * k };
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

  private get selectedWire(): number | null {
    return this.selection && 'wire' in this.selection ? this.selection.wire : null;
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

  /** The corners of a wire between the ports it joins, or null when a part it joins is not on the board. Kept by its ends until a body moves. */
  private path(wire: WireInfo, bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): Point[] | null {
    const from = ports.find(p => p.part === wire.from && p.name === wire.fromPort && p.dir === 'out');
    const to = ports.find(p => p.part === wire.to && p.name === wire.toPort && p.dir === 'in');
    if (!from || !to) return null;
    let shape = this.shapes.get(bodies);
    if (shape === undefined) {
      shape = [...bodies.values()].map(b => `${b.x},${b.y}`).join(' ');
      this.shapes.set(bodies, shape);
    }
    if (shape !== this.routed.shape) this.routed = { shape, paths: new Map() };
    const key = `${from.x},${from.y},${to.x},${to.y}`;
    let path = this.routed.paths.get(key);
    if (!path) {
      path = route(from, to, [...bodies.values()]);
      this.routed.paths.set(key, path);
    }
    return path;
  }

  private reach(): number {
    return Math.max(PORT_REACH.world, PORT_REACH.screen / this.view.k);
  }

  /** The wire whose path is nearest a world point within reach, of equals the one drawn on top (the selected wire, else the last drawn), or null. */
  private wireAt(world: Point, bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): number | null {
    return nearestPath(drawOrder(this.host.wires(), this.selectedWire), wire => this.path(wire, bodies, ports), world, WIRE_REACH / this.view.k)?.id ?? null;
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

  /** Pan the least that shows a part, with the room round it, clear of the panels over the canvas. */
  private bring(id: number): void {
    const part = this.host.part(id);
    const row = part && this.host.row(part.kind);
    if (part && row) this.keepInView(part, partRoom(row.ports));
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    const carry = this.carry;
    if (carry) {
      // With a part in hand the first press places it where it lifts, so the board does not select or drag. A second
      // pointer makes it a pinch, which pans and zooms as it does with none held, and places nothing.
      if (carry.drag !== null) return;
      this.canvas.setPointerCapture(e.pointerId);
      const first = this.pointers.size === 0;
      this.pointers.set(e.pointerId, this.screen(e));
      carry.press = first ? e.pointerId : null;
      if (first) this.carryTo(e);
      return;
    }
    this.canvas.setPointerCapture(e.pointerId);
    this.hoverOn(null);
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
      // A press on a tile selects it once it lifts without moving; a drag moves it and selects nothing.
      this.drag = { id: part.id, pointer: e.pointerId, dx: world.x - part.x, dy: world.y - part.y, began: at, moved: false, want: { x: part.x, y: part.y }, x: part.x, y: part.y };
    } else {
      this.tap = { pointer: e.pointerId, at, wire: this.wireAt(world, bodies, ports) };
    }
  }

  private move(e: PointerEvent): void {
    const before = this.pointers.get(e.pointerId);
    const now = this.screen(e);
    const carry = this.carry;
    if (carry) {
      if (carry.drag !== null) return;
      // A pointer pressed beside the one that places is a pinch: it pans and zooms, and the ghost keeps its place on the board.
      if (before && carry.press !== e.pointerId) {
        const others = [...this.pointers].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
        this.pointers.set(e.pointerId, now);
        this.panZoom(before, now, others);
        return;
      }
      if (before) this.pointers.set(e.pointerId, now);
      this.carryTo(e);
      return;
    }
    if (!before) {
      const world = toWorld(this.view, now);
      const bodies = this.bodies();
      const ports = this.ports(bodies);
      const item = itemAt(this.spots, world, this.itemReach());
      const port = nearestPort(ports, world, this.reach());
      const under = partAt(this.host.parts(), world);
      const overPort = item === null && port !== null;
      const overPart = item === null && under !== null;
      this.canvas.classList.toggle('over-item', item !== null);
      this.canvas.classList.toggle('over-port', overPort);
      this.canvas.classList.toggle('over-part', overPart && !overPort);
      this.canvas.classList.toggle('over-wire', item === null && !overPort && !overPart && this.wireAt(world, bodies, ports) !== null);
      if (e.pointerType !== 'touch') this.hoverOn(port?.part ?? under);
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
      if (!drag.moved && Math.hypot(now.x - drag.began.x, now.y - drag.began.y) <= TAP_SLOP) return;
      drag.moved = true;
      const world = toWorld(this.view, now);
      const to = { x: snap(world.x - drag.dx), y: snap(world.y - drag.dy) };
      drag.want = to;
      const part = this.host.part(drag.id);
      const at = part ? this.dragTo(part, to) : to;
      drag.x = at.x;
      drag.y = at.y;
      this.schedule();
      return;
    }
    this.panZoom(before, now, others);
  }

  /** A pressed pointer moved from `before` to `now` while `others` are down: alone it pans, with one other it pans by the midpoint's move and zooms by the change in their distance. */
  private panZoom(before: Point, now: Point, others: readonly Point[]): void {
    const other = others[0];
    if (!other || others.length > 1) {
      if (!other) this.setView(panBy(this.view, now.x - before.x, now.y - before.y));
      return;
    }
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
    const carry = this.carry;
    if (carry) {
      if (carry.drag === null && carry.press === e.pointerId) {
        carry.press = null;
        if (this.within(e)) {
          this.carryTo(e);
          this.drop(e.shiftKey);
        }
      }
      return;
    }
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
      const ports = this.ports(bodies);
      const target = this.pullTarget(pull, bodies, ports);
      const origin = { part: pull.origin.part, port: pull.origin.name };
      if (target) {
        const other = { part: target.part, port: target.name };
        if (pull.origin.dir === 'out') this.host.join(origin, other);
        else this.host.join(other, origin);
        return;
      }
      // Let go on a port or a part it cannot join, or on empty board: nothing is drawn, and the player is told why.
      const hit = partAt([...bodies].map(([id, body]) => ({ id, x: body.x, y: body.y })), pull.at);
      const others = ports.filter(p => p.part !== pull.origin.part || p.name !== pull.origin.name || p.dir !== pull.origin.dir);
      const near = nearestPort(others, pull.at, this.reach()) ?? others.find(p => p.part === hit && p.dir !== pull.origin.dir) ?? others.find(p => p.part === hit);
      if (!near) {
        this.host.refuse('wire', NO_PORT);
        return;
      }
      if (near.dir === pull.origin.dir) this.host.refuse('wire', SAME_WAY[near.dir]);
      else if (pull.origin.dir === 'out') this.host.join(origin, { part: near.part, port: near.name });
      else this.host.join({ part: near.part, port: near.name }, origin);
      return;
    }
    const drag = this.drag;
    if (drag && drag.pointer === e.pointerId) {
      this.drag = null;
      const part = this.host.part(drag.id);
      // A press that did not move is a click, which selects the tile; a drag moves it and opens no panel.
      if (!drag.moved) this.select(drag.id);
      // The view may have moved since the pointer last did: the part stops where its room shows now.
      else if (part) this.moveTo(part, drag.want);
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
    if (this.carry) this.carry.press = null;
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
    if (this.carry && this.carryKey(this.carry, e)) {
      e.preventDefault();
      return;
    }
    const arrow = ARROWS[e.key];
    const selectedPart = this.selectedPart;
    const part = selectedPart === null ? undefined : this.host.part(selectedPart);
    if (arrow && part && !e.shiftKey) {
      // A placed part stops at the edge as a drag does, and the view stays where it is.
      this.moveTo(part, { x: part.x + arrow[0] * CELL, y: part.y + arrow[1] * CELL });
      this.schedule();
    } else if (arrow) this.setView(panBy(this.view, -arrow[0] * KEY_PAN, -arrow[1] * KEY_PAN));
    else if (e.key === 'n' || e.key === 'N') {
      const ids = [...this.host.parts()].map(p => p.id);
      if (ids.length === 0) return;
      const at = selectedPart === null ? -1 : ids.indexOf(selectedPart);
      const step = e.shiftKey ? -1 : 1;
      const next = at < 0 ? (step > 0 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length;
      this.select(ids[next]!);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && part) {
      this.host.remove(part.id);
      this.select(null);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection && 'wire' in this.selection) this.host.unwire(this.selection.wire);
    else if (e.key === 'Escape' && this.pull) this.endPull();
    else if (e.key === 'Escape' && this.looking !== null) this.look(null, false);
    else if (e.key === 'Escape' && this.selection !== null) this.select(null);
    else if (e.key === 'i' || e.key === 'I') this.lookNext(e.shiftKey ? -1 : 1);
    else if (e.key === 'c' || e.key === 'C') {
      if (part) this.bring(part.id);
    } else if (e.key === '+' || e.key === '=') this.zoom(1);
    else if (e.key === '-' || e.key === '_') this.zoom(-1);
    else if (e.key === 'f' || e.key === 'F') this.fit();
    else return;
    e.preventDefault();
  }

  /** Zoom in (1) or out (-1) one step about the middle of the canvas. At a limit nothing moves, and the host is told why. */
  zoom(step: 1 | -1): void {
    const view = zoomAt(this.view, { x: this.width / 2, y: this.height / 2 }, step > 0 ? KEY_ZOOM : 1 / KEY_ZOOM);
    if (view.k === this.view.k) this.host.refuse('zoom', step > 0 ? ZOOM.closest : ZOOM.smallest);
    else this.setView(view);
  }

  private draw(): void {
    const now = performance.now();
    const seconds = this.animating ? Math.min(MAX_STEP_SECONDS, (now - this.drawnAt) / 1000) : 0;
    this.drawnAt = now;
    if (this.pace.running) this.flow += seconds * 1000;
    const ctx = this.ctx;
    const d = this.dpr;
    const { x, y, k } = this.view;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.setTransform(d * k, 0, 0, d * k, -x * d * k, -y * d * k);
    const far = toWorld(this.view, { x: this.width, y: this.height });
    this.drawGrid(far);
    const bodies = this.bodies();
    const ports = this.ports(bodies);
    const land = this.landing();
    const lines = this.host.lines(ITEM.max);
    // Names and lines of items at the edge of what the canvas shows are fitted inside it.
    const shown = shownSpan(this.view, this.width, this.host.cover());
    this.plates = [];
    const marked = this.drawWires(bodies, ports, lines);
    const names = this.drawParts(far, this.portStates(bodies, ports, land?.links ?? NO_LINKS));
    // The selected wire's ends are marked over the tiles' port dots, so both ends show.
    if (marked) drawWireEnds(this.ctx, marked, this.theme, this.view.k);
    // A signal wire's number is drawn over the tiles, so a short wire still shows it.
    for (const plate of this.plates) drawSignalValue(this.ctx, plate.at, plate.shown, this.theme, this.view.k);
    // A count beside a line moves past its port's name while the name is written there.
    const drawn = new Map(names.map(name => [name.id, name]));
    const { flying, labels } = this.drawItems(bodies, ports, lines, shown, (part, port) => {
      const name = drawn.get(part);
      return name !== undefined && (name.named || (name.state.get(port) ?? 'idle') !== 'idle');
    });
    // Port names and the counts beside lines go on last, each on a plate, so no wire or item is ever drawn over one.
    for (const name of names) drawPortNames(this.ctx, name.at, name.row, name.state, name.named, shown, this.theme);
    for (const label of labels) drawLabel(this.ctx, label, this.theme, this.view.k);
    this.drawPull(bodies, ports);
    this.drawGhost(bodies, ports, land, shown);
    this.animating = this.pace.running && flying;
    if (this.animating) this.schedule();
  }

  /** A dot at every cell corner, a larger one every few cells. */
  private drawGrid(far: Point): void {
    const { ctx } = this;
    const { x, y, k } = this.view;
    const first = Math.floor(x / CELL);
    const last = Math.ceil(far.x / CELL);
    const top = Math.floor(y / CELL);
    const bottom = Math.ceil(far.y / CELL);
    ctx.fillStyle = this.gridColor;
    for (const major of [false, true]) {
      const size = (major ? GRID.majorDot : GRID.dot) / k;
      ctx.globalAlpha = major ? GRID.majorAlpha : GRID.alpha;
      ctx.beginPath();
      for (let j = top; j <= bottom; j++) {
        const row = j % GRID.major === 0;
        for (let i = first; i <= last; i++) {
          if ((row && i % GRID.major === 0) !== major) continue;
          ctx.rect(i * CELL - size / 2, j * CELL - size / 2, size, size);
        }
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** How each port looks: those a wire being pulled could join, and the one it would join. */
  private portStates(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[], links: readonly Hookup[]): Map<number, Map<string, PortState>> {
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
    for (const link of links) mark({ part: link.part, port: link.port }, 'aim');
    if (this.aimed) mark(this.aimed, 'aim');
    return states;
  }

  /**
   * Draws every wire, amber where its queue is full, the selected one last so it lies over the rest, and keeps the numbers
   * signal wires carry to write over the tiles. Returns the selected wire's path, or null when no wire is selected or drawn.
   */
  private drawWires(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[], lines: readonly LineReading[]): Point[] | null {
    const chosen = this.selectedWire;
    const wires = [...this.host.wires()];
    const full = fullWires(lines, wires);
    let marked: Point[] | null = null;
    for (const wire of drawOrder(wires, chosen)) {
      const path = this.path(wire, bodies, ports);
      if (!path) continue;
      drawWire(this.ctx, path, wire.carries, wire.id === chosen, full.has(wire.id), this.theme, this.view.k);
      if (wire.id === chosen) marked = path;
      const said = wire.carries === 'signal' ? this.host.signal(wire.id) : null;
      if (said !== null) this.plates.push({ at: pointAlong(path, 0.5), shown: said });
    }
    return marked;
  }

  /** Every item where it is, and the items still travelling down their wires: whether some are still travelling, and the counts to write beside the lines. */
  private drawItems(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[], lines: readonly LineReading[], shown: Span, named: (part: number, port: string) => boolean): { flying: boolean; labels: readonly Label[] } {
    const { k } = this.view;
    const wires = new Map([...this.host.wires()].map(w => [w.id, w]));
    // Every count beside a port keeps clear of every wire drawn.
    const paths: Point[][] = [];
    for (const wire of wires.values()) {
      const path = this.path(wire, bodies, ports);
      if (path) paths.push(path);
    }
    const laid = layItems(lines, bodies, ports, named, shown, paths);
    const flying = this.flights.active(this.flow);
    const where = new Map(laid.spots.map(s => [s.id, s]));
    // An item is on its wire until it lands; one that has already moved on from the queue it flew to is shown where it is.
    const flights = flying.filter(f => {
      const spot = where.get(f.item);
      const to = wires.get(f.wire)?.to;
      return to !== undefined && (!spot || (spot.place === 'queued' && spot.part === to));
    });
    const away = new Set(flights.map(f => f.item));
    this.spots = laid.spots.filter(s => !away.has(s.id));
    // Pointing at a piece of a plan lights the rest of it: its bars and rings.
    const lit = this.looking ? planOf(laid.spots, this.looking.id) : null;
    const siblings = lit === null ? new Set<number>() : piecesOf(laid.spots, lit);
    const ringOf = (id: number): Ring => (this.looking?.id === id ? 'looked' : siblings.has(id) ? 'lit' : 'none');
    for (const bar of planBars(this.spots)) drawPlanBar(this.ctx, bar, bar.plan === lit, this.theme, k);
    for (const s of this.spots) {
      drawItem(this.ctx, s.x, s.y, s.type, s.place === 'in work', ringOf(s.id), this.theme, k);
      const fill = gaugeOf(s, this.host.itemTank(s.id));
      if (fill !== null) drawItemGauge(this.ctx, s.x, s.y, fill, this.theme, k);
      if (gaveUp(s)) drawStrike(this.ctx, s.x, s.y, this.theme, k);
    }
    for (const f of flights) {
      const wire = wires.get(f.wire);
      const path = wire && this.path(wire, bodies, ports);
      if (!path) continue;
      const at = pointAlong(path, f.progress);
      drawItem(this.ctx, at.x, at.y, f.type, false, ringOf(f.item), this.theme, k);
    }
    this.report(away);
    return { flying: flying.length > 0, labels: laid.labels };
  }

  /** The wire being pulled, ending on the port it would join or else on the pointer. */
  private drawPull(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[]): void {
    const pull = this.pull;
    if (!pull?.moved) return;
    const target = this.pullTarget(pull, bodies, ports);
    const end: Point = target ?? pull.at;
    const [from, to] = pull.origin.dir === 'out' ? [pull.origin, end] : [end, pull.origin];
    drawWire(this.ctx, route(from, to, [...bodies.values()]), pull.origin.carries, true, false, this.theme, this.view.k);
  }

  /** The part in hand, half faded where it would land, with its port names, and the wires it would draw there. */
  private drawGhost(bodies: ReadonlyMap<number, Rect>, ports: readonly PortAt[], land: Landing | null, shown: Span): void {
    const carry = this.carry;
    const row = carry && this.host.row(carry.kind);
    if (!land || !row) return;
    const { ctx, theme } = this;
    const k = this.view.k;
    const { at, links } = land;
    if (land.blocked !== null) {
      this.drawBlocked(at, BLOCKED_WORDS[land.blocked] ?? '');
      return;
    }
    const mine = portPoints(at, row.ports);
    const around = [...bodies.values(), { x: at.x, y: at.y, w: PART.w, h: PART.h }];
    for (const link of links) {
      const joined = mine.find(p => p.name === link.ghostPort && p.dir === link.ghostDir);
      const theirs = ports.find(p => p.part === link.part && p.name === link.port);
      if (!joined || !theirs) continue;
      const [from, to] = link.ghostDir === 'out' ? [joined, theirs] : [theirs, joined];
      drawWire(ctx, route(from, to, around), joined.carries, true, false, theme, k);
    }
    const states = links.length > 0 ? new Map<string, PortState>(links.map(link => [link.ghostPort, 'aim'])) : NO_STATES;
    ctx.globalAlpha = GHOST_ALPHA;
    drawBody(ctx, at.x, at.y, null, row, false, null, null, null, NO_MARKS, theme, k);
    drawPorts(ctx, at, row, states, NO_LIT, theme, k);
    drawPortNames(ctx, at, row, states, true, shown, theme);
    ctx.globalAlpha = 1;
  }

  /** A ghost where it may not stand: an outline and the word that says why, with no body and no wire. */
  private drawBlocked(at: Point, said: string): void {
    const { ctx, theme } = this;
    const k = this.view.k;
    ctx.strokeStyle = theme.red;
    ctx.lineWidth = 2 / k;
    ctx.setLineDash([6 / k, 4 / k]);
    ctx.strokeRect(at.x, at.y, PART.w, PART.h);
    ctx.setLineDash([]);
    ctx.font = `14px ${theme.mono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // The word sits on a plate, so it reads over the tile it covers.
    const word = ctx.measureText(said).width;
    ctx.fillStyle = theme.fill;
    ctx.fillRect(at.x + (PART.w - word) / 2 - 6, at.y + PART.h / 2 - 10, word + 12, 20);
    ctx.fillStyle = theme.red;
    ctx.fillText(said, at.x + PART.w / 2, at.y + PART.h / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  /** Every part in placement order, the one being dragged last and where it is dragged to; the port names each drawn part shows, to write once everything else is drawn. */
  private drawParts(far: Point, states: ReadonlyMap<number, ReadonlyMap<string, PortState>>): Named[] {
    const { x, y, k } = this.view;
    const drag = this.drag;
    const now = performance.now();
    const names: Named[] = [];
    const body = (kind: string, px: number, py: number, id: number) => {
      const row = this.host.row(kind);
      // Port names reach past the body, so a part just off screen still draws.
      if (!row || px > far.x + PART.w || py > far.y || px + 2 * PART.w < x || py + PART.h < y) return;
      const selected = id === this.selectedPart;
      const control = this.host.control(id);
      const until = this.flashes.get(id);
      if (until !== undefined && until <= now) this.flashes.delete(id);
      const tools = this.host.tools(id);
      const marks = { context: this.host.context(id), conflict: until !== undefined && until > now, access: toolsWord(tools), asking: askingWord(tools) };
      const at = { x: px, y: py };
      const state = states.get(id) ?? NO_STATES;
      drawBody(this.ctx, px, py, id, row, selected, this.host.tank(id), this.host.state(id), tileLine(control, this.host.name), marks, this.theme, k);
      drawPorts(this.ctx, at, row, state, control && control.on.length > 0 ? new Set(control.on) : NO_LIT, this.theme, k);
      // A tile being dragged shows its port names, as one pointed at does.
      names.push({ id, at, row, state, named: selected || id === this.hover || (drag?.moved === true && drag.id === id) });
    };
    for (const part of this.host.parts()) if (!drag || drag.id !== part.id) body(part.kind, part.x, part.y, part.id);
    const dragged = drag && this.host.part(drag.id);
    if (drag && dragged) body(dragged.kind, drag.x, drag.y, drag.id);
    return names;
  }
}
