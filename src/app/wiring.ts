/** Which ports a wire may join, which wires feed a full queue, and what to call a part. No DOM. */
import type { Carries } from '../engine/item';
import type { PartRow, PortRow } from '../engine/part';
import type { LineReading } from '../engine/readings';
import { CELL, PART, ROOM, bodyGap, bodyGaps, type Point } from './geometry';

export interface PortRef {
  readonly part: number;
  readonly port: string;
}

/** A port with the direction and type that decide what it may join. */
export interface PortEnd extends PortRef {
  readonly dir: 'in' | 'out';
  readonly carries: Carries;
}

/** What the UI needs to know of a wire. */
export interface WireInfo {
  readonly id: number;
  readonly from: number;
  readonly fromPort: string;
  readonly to: number;
  readonly toPort: string;
  readonly carries: Carries;
}

/** The work wires whose input queue holds all it can. */
export function fullWires(lines: readonly LineReading[], wires: Iterable<Pick<WireInfo, 'id' | 'to' | 'toPort' | 'carries'>>): Set<number> {
  const out = new Set<number>();
  for (const wire of wires) {
    if (wire.carries === 'signal') continue;
    if (lines.some(l => l.place === 'queued' && l.part === wire.to && l.port === wire.toPort && l.size > 0 && l.count >= l.size)) out.add(wire.id);
  }
  return out;
}

/** Two parts of one kind are told apart by their number. */
export function partName(kind: string, id: number): string {
  return `${kind} ${id}`;
}

/** What the player is told when a wire is taken away: its two ends, as they read on the board. */
export function unwiredSentence(wire: Pick<WireInfo, 'from' | 'fromPort' | 'to' | 'toPort'>, name: (part: number) => string): string {
  return `Unwired ${name(wire.from)} ${wire.fromPort} from ${name(wire.to)} ${wire.toPort}.`;
}

/** The wires in the order they were drawn, with the one whose id is `top` last, so it is drawn over the rest and wins a tie under the pointer. */
export function* drawOrder<T extends { readonly id: number }>(wires: Iterable<T>, top: number | null): Generator<T> {
  let last: T | undefined;
  for (const wire of wires) {
    if (wire.id === top) last = wire;
    else yield wire;
  }
  if (last) yield last;
}

/**
 * Which of `targets` a port's list stands on when it is built again: the target the player chose (`kept`), found by its part
 * and port wherever it stands now. A chosen target no longer open, as one just wired, gives way to the next target after it in
 * `before`, the list the choice was made in, that is still open, wrapping to the start. The first target when none of those is open.
 */
export function keptTarget(targets: readonly PortRef[], kept: PortRef, before: readonly PortRef[]): number {
  const here = targets.findIndex(t => t.part === kept.part && t.port === kept.port);
  if (here >= 0) return here;
  const was = before.findIndex(t => t.part === kept.part && t.port === kept.port);
  if (was < 0) return 0;
  for (let n = 1; n < before.length; n++) {
    const next = before[(was + n) % before.length]!;
    const at = targets.findIndex(t => t.part === next.part && t.port === next.port);
    if (at >= 0) return at;
  }
  return 0;
}

const key = (from: number, fromPort: string, to: number, toPort: string) => `${from}\0${fromPort}\0${to}\0${toPort}`;

/**
 * Every port a wire from `end` could reach: the other direction, the same type, not yet joined to
 * it. A part's own ports count, so a loop can close on one part. In placement order, then row order.
 */
export function reachable(
  parts: Iterable<{ readonly id: number; readonly kind: string }>,
  rowOf: (kind: string) => PartRow | undefined,
  wires: Iterable<WireInfo>,
  end: PortEnd,
): PortRef[] {
  const joined = new Set<string>();
  for (const w of wires) joined.add(key(w.from, w.fromPort, w.to, w.toPort));
  const out: PortRef[] = [];
  for (const part of parts) {
    for (const port of rowOf(part.kind)?.ports ?? []) {
      if (port.dir === end.dir || port.carries !== end.carries) continue;
      const taken = end.dir === 'out' ? joined.has(key(end.part, end.port, part.id, port.name)) : joined.has(key(part.id, port.name, end.part, end.port));
      if (!taken) out.push({ part: part.id, port: port.name });
    }
  }
  return out;
}

/** How far a part being placed reaches to wire itself, between the two bodies along each axis: the room every tile keeps (`ROOM`), rounded up to the grid. */
export const REACH = { side: Math.ceil(ROOM.side / CELL) * CELL, stacked: Math.ceil(ROOM.stacked / CELL) * CELL } as const;

/** How many cells either way of the spot pointed at a part may settle to find its room. */
const SETTLE_CELLS = 10;

/** The wire a part being placed would draw to a part already on the board: its port, and which of the new part's ports it joins. */
export interface Hookup extends PortRef {
  readonly ghostPort: string;
  /** The new part's port is an input (the wire runs from the placed part into it) or an output. */
  readonly ghostDir: 'in' | 'out';
}

/** A row's first work output of each type: the main outcome. Its later outputs (failed, gave up) are left for the player to wire, and so is every signal. */
function mainOutputs(ports: readonly PortRow[]): PortRow[] {
  const seen = new Set<Carries>();
  return ports.filter(p => p.dir === 'out' && p.carries !== 'signal' && !seen.has(p.carries) && seen.add(p.carries));
}

/**
 * The wire a new part of `kind` placed with its top-left corner at `at` draws by itself, or null.
 * A placed part within reach of it (`REACH` along each axis between the bodies), and not under it, counts when the two
 * have exactly one pair of work ports to join: an output of one and an input of the other that carry the same
 * thing, the output a main outcome, and neither port wired already. A signal port is never joined this way, so
 * placing a part never holds, routes or triggers it. A part that drops what it takes never wires itself, either
 * way round. Of several such parts the nearest wins, the earlier placed on a tie.
 */
export function hookup(
  kind: string,
  at: Point,
  parts: Iterable<{ readonly id: number; readonly kind: string; readonly x: number; readonly y: number }>,
  rowOf: (kind: string) => PartRow | undefined,
  wires: Iterable<WireInfo>,
): Hookup | null {
  const ghost = rowOf(kind);
  // A part that takes work off the board for good is wired by hand: a main outcome never flows into it by itself.
  if (!ghost || ghost.drops) return null;
  const used = new Set<string>();
  for (const w of wires) {
    used.add(`${w.from}\0${w.fromPort}`);
    used.add(`${w.to}\0${w.toPort}`);
  }
  const ghostOut = mainOutputs(ghost.ports);
  const ghostIn = ghost.ports.filter(p => p.dir === 'in' && p.carries !== 'signal');
  let best: Hookup | null = null;
  let near = Infinity;
  for (const part of parts) {
    const row = rowOf(part.kind);
    const gap = bodyGap(at, part);
    const gaps = bodyGaps(at, part);
    const under = Math.abs(at.x - part.x) < PART.w && Math.abs(at.y - part.y) < PART.h;
    if (!row || row.drops || under || gaps.x > REACH.side || gaps.y > REACH.stacked || gap >= near) continue;
    const free = (p: PortRow) => !used.has(`${part.id}\0${p.name}`);
    const pairs: Hookup[] = [];
    for (const g of ghostOut) for (const p of row.ports) if (p.dir === 'in' && p.carries === g.carries && free(p)) pairs.push({ part: part.id, port: p.name, ghostPort: g.name, ghostDir: 'out' });
    for (const p of mainOutputs(row.ports)) if (free(p)) for (const g of ghostIn) if (g.carries === p.carries) pairs.push({ part: part.id, port: p.name, ghostPort: g.name, ghostDir: 'in' });
    if (pairs.length === 1) {
      best = pairs[0]!;
      near = gap;
    }
  }
  return best;
}

/**
 * Where a part of `kind` pointed at `at` settles. A part that wires itself to a placed part (see `hookup`) and sits
 * nearer it than `ROOM` along both axes moves to the nearest spot on the grid that keeps that room and draws the same
 * wire, so both tiles' names, counts and the wire between them read. It keeps the way the two were put: a part pointed
 * beside its neighbour (further off along the row than up or down, in tile sizes) keeps `ROOM.side` across, and one
 * pointed above or below keeps `ROOM.stacked`; only where no such spot is open does it take the room the other way.
 * Of spots as near, one in the same row comes first, then one to the right, then one below. `open` says whether a spot
 * may be taken: it keeps its room from every tile, and the names there show. A part that wires to nothing, or already has
 * its room from the part it wires to, stays at `at`, and so does one with no open spot within `SETTLE_CELLS`.
 */
export function settle(
  kind: string,
  at: Point,
  parts: readonly { readonly id: number; readonly kind: string; readonly x: number; readonly y: number }[],
  rowOf: (kind: string) => PartRow | undefined,
  wires: readonly WireInfo[],
  open: (spot: Point) => boolean,
): Point {
  const link = hookup(kind, at, parts, rowOf, wires);
  const other = link && parts.find(p => p.id === link.part);
  if (!link || !other) return at;
  const beside = Math.abs(at.x - other.x) / PART.w >= Math.abs(at.y - other.y) / PART.h;
  const room = (spot: Point) => {
    const gap = bodyGaps(spot, other);
    return { side: gap.x >= ROOM.side, stacked: gap.y >= ROOM.stacked };
  };
  const here = room(at);
  if (here.side || here.stacked) return at;
  let best: Point | null = null;
  let rank: number[] = [];
  for (let i = -SETTLE_CELLS; i <= SETTLE_CELLS; i++) {
    for (let j = -SETTLE_CELLS; j <= SETTLE_CELLS; j++) {
      const spot = { x: at.x + i * CELL, y: at.y + j * CELL };
      const kept = room(spot);
      if (!kept.side && !kept.stacked) continue;
      const order = [(beside ? kept.side : kept.stacked) ? 0 : 1, Math.hypot(i, j), j === 0 ? 0 : 1, i >= 0 ? 0 : 1, j >= 0 ? 0 : 1];
      const differs = order.findIndex((v, n) => v !== rank[n]);
      if (best && (differs < 0 || order[differs]! > rank[differs]!)) continue;
      if (!open(spot)) continue;
      const now = hookup(kind, spot, parts, rowOf, wires);
      if (now?.part !== link.part || now.port !== link.port || now.ghostPort !== link.ghostPort) continue;
      best = spot;
      rank = order;
    }
  }
  return best ?? at;
}

/** How many cells either way of the middle of the view a part picked up with the keyboard looks for a spot to start at. */
const START_CELLS = 24;

/**
 * Where a part picked up with the keyboard starts, near `at` (the last part placed, or the middle of the view): the nearest spot
 * on the grid that keeps `ROOM` from every placed part, side by side or stacked, so the ghost never starts over a tile or crowding
 * one, and starts where it wires itself to the part placed before it when the two have one pair of ports to join. `pan` says how
 * far the view would have to move to show a spot, 0 where it shows already: a spot that shows comes first, then the nearest, then
 * the least pan. Of spots as near, one below comes first, then one to the right. Null when no spot within `START_CELLS` keeps its room.
 */
export function startSpot(at: Point, parts: readonly { readonly x: number; readonly y: number }[], pan: (spot: Point) => number): Point | null {
  let best: Point | null = null;
  let rank: number[] = [];
  for (let i = -START_CELLS; i <= START_CELLS; i++) {
    for (let j = -START_CELLS; j <= START_CELLS; j++) {
      const spot = { x: at.x + i * CELL, y: at.y + j * CELL };
      const roomy = parts.every(part => {
        const gap = bodyGaps(spot, part);
        return gap.x >= ROOM.side || gap.y >= ROOM.stacked;
      });
      if (!roomy) continue;
      const moved = pan(spot);
      const order = [moved > 0 ? 1 : 0, Math.hypot(i, j), moved, j > 0 ? 0 : 1, i > 0 ? 0 : 1];
      const differs = order.findIndex((v, n) => v !== rank[n]);
      if (best && (differs < 0 || order[differs]! > rank[differs]!)) continue;
      best = spot;
      rank = order;
    }
  }
  return best;
}
