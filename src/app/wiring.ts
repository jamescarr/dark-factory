/** Which ports a wire may join, which wires feed a full queue, and what to call a part. No DOM. */
import type { Carries } from '../engine/item';
import type { PartRow, PortRow } from '../engine/part';
import type { LineReading } from '../engine/readings';
import { CELL, PART, ROOM, bodyGaps, type Point } from './geometry';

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

/** How far a part being placed reaches along its row to wire itself, between the two bodies: the room tiles keep side by side (`ROOM.side`), rounded up to the grid. */
export const REACH = { side: Math.ceil(ROOM.side / CELL) * CELL } as const;

/** How many cells either way of the spot pointed at a part may settle to find its room. */
const SETTLE_CELLS = 10;

/** A wire a part being placed would draw to a part already on the board: its port, and which of the new part's ports it joins. */
export interface Hookup extends PortRef {
  readonly ghostPort: string;
  /** The new part's port is an input (the wire runs from the placed part on its left into it) or an output (into the placed part on its right). */
  readonly ghostDir: 'in' | 'out';
}

/** A row's first work output of each type: the main outcome. Its later outputs (failed, gave up) are left for the player to wire, and so is every signal. */
function mainOutputs(ports: readonly PortRow[]): PortRow[] {
  const seen = new Set<Carries>();
  return ports.filter(p => p.dir === 'out' && p.carries !== 'signal' && !seen.has(p.carries) && seen.add(p.carries));
}

/**
 * A row's work inputs that work flows into from the left: every one but a way back. A way back is an input that carries what
 * the part's own main outcome carries, on a part with another work input (a worker's rework); the player wires it.
 */
function flowInputs(ports: readonly PortRow[]): PortRow[] {
  const work = ports.filter(p => p.dir === 'in' && p.carries !== 'signal');
  if (work.length < 2) return work;
  const back = new Set(mainOutputs(ports).map(p => p.carries));
  return work.filter(p => !back.has(p.carries));
}

/**
 * The wires a new part of `kind` placed with its top-left corner at `at` draws by itself, the way work flows: from the tile
 * on its left into it, then from it into the tile on its right; none, one or both. A placed tile counts only beside it in its
 * row (the two tops less than half a tile's height apart, the bodies clear of each other and at most `REACH.side` apart);
 * a tile above or below never does. The left tile counts when exactly one of its main outcomes and one of the new part's
 * flow inputs (see `flowInputs`) carry the same thing, the right tile when exactly one of the new part's main outcomes and
 * one of its flow inputs do, and neither port is wired already. A signal port is never joined this way, so placing a part
 * never holds, routes or triggers it. A part that drops what it takes never wires itself, either way round. Of several
 * tiles that count on one side the nearest wins, the earlier placed on a tie.
 */
export function hookup(
  kind: string,
  at: Point,
  parts: Iterable<{ readonly id: number; readonly kind: string; readonly x: number; readonly y: number }>,
  rowOf: (kind: string) => PartRow | undefined,
  wires: Iterable<WireInfo>,
): Hookup[] {
  const ghost = rowOf(kind);
  // A part that takes work off the board for good is wired by hand: a main outcome never flows into it by itself.
  if (!ghost || ghost.drops) return [];
  const used = new Set<string>();
  for (const w of wires) {
    used.add(`${w.from}\0${w.fromPort}`);
    used.add(`${w.to}\0${w.toPort}`);
  }
  const ghostOut = mainOutputs(ghost.ports);
  const ghostIn = flowInputs(ghost.ports);
  let left: Hookup | null = null;
  let right: Hookup | null = null;
  let nearLeft = Infinity;
  let nearRight = Infinity;
  for (const part of parts) {
    const row = rowOf(part.kind);
    const onLeft = part.x < at.x;
    const gap = bodyGaps(at, part).x;
    const beside = Math.abs(at.y - part.y) < PART.h / 2 && Math.abs(at.x - part.x) >= PART.w;
    if (!row || row.drops || !beside || gap > REACH.side || gap >= (onLeft ? nearLeft : nearRight)) continue;
    const free = (p: PortRow) => !used.has(`${part.id}\0${p.name}`);
    const pairs: Hookup[] = [];
    if (onLeft) {
      for (const p of mainOutputs(row.ports)) if (free(p)) for (const g of ghostIn) if (g.carries === p.carries) pairs.push({ part: part.id, port: p.name, ghostPort: g.name, ghostDir: 'in' });
    } else {
      for (const g of ghostOut) for (const p of flowInputs(row.ports)) if (p.carries === g.carries && free(p)) pairs.push({ part: part.id, port: p.name, ghostPort: g.name, ghostDir: 'out' });
    }
    if (pairs.length !== 1) continue;
    if (onLeft) {
      left = pairs[0]!;
      nearLeft = gap;
    } else {
      right = pairs[0]!;
      nearRight = gap;
    }
  }
  return [left, right].filter(link => link !== null);
}

/**
 * Where a part of `kind` pointed at `at` settles. A part that wires itself to placed parts (see `hookup`) and sits nearer
 * one of them than `ROOM.side` moves to the nearest spot on the grid that keeps that room from each and still draws every
 * one of those wires, so the tiles' names, counts and the wires between them read; it may draw the other side's wire there
 * too. Of spots as near, one in the same row comes first, then one to the right, then one below. `open` says whether a spot
 * may be taken: it keeps its room from every tile, and the names there show. A part that wires to nothing, or already has
 * its room from the parts it wires to, stays at `at`, and so does one with no open spot within `SETTLE_CELLS`.
 */
export function settle(
  kind: string,
  at: Point,
  parts: readonly { readonly id: number; readonly kind: string; readonly x: number; readonly y: number }[],
  rowOf: (kind: string) => PartRow | undefined,
  wires: readonly WireInfo[],
  open: (spot: Point) => boolean,
): Point {
  const links = hookup(kind, at, parts, rowOf, wires);
  const others = parts.filter(p => links.some(link => link.part === p.id));
  if (others.length === 0) return at;
  const roomy = (spot: Point) => others.every(other => bodyGaps(spot, other).x >= ROOM.side);
  if (roomy(at)) return at;
  let best: Point | null = null;
  let rank: number[] = [];
  for (let i = -SETTLE_CELLS; i <= SETTLE_CELLS; i++) {
    for (let j = -SETTLE_CELLS; j <= SETTLE_CELLS; j++) {
      const spot = { x: at.x + i * CELL, y: at.y + j * CELL };
      if (!roomy(spot)) continue;
      const order = [Math.hypot(i, j), j === 0 ? 0 : 1, i >= 0 ? 0 : 1, j >= 0 ? 0 : 1];
      const differs = order.findIndex((v, n) => v !== rank[n]);
      if (best && (differs < 0 || order[differs]! > rank[differs]!)) continue;
      if (!open(spot)) continue;
      const now = hookup(kind, spot, parts, rowOf, wires);
      if (!links.every(link => now.some(n => n.part === link.part && n.port === link.port && n.ghostPort === link.ghostPort))) continue;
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
 * one. `pan` says how far the view would have to move to show a spot, 0 where it shows already: a spot that shows comes first, then
 * the nearest, then the least pan. Of spots as near, one below comes first, then one to the right. Null when no spot within
 * `START_CELLS` keeps its room.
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
