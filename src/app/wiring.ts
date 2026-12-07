/** Which ports a wire may join, which wires feed a full queue, and what to call a part. No DOM. */
import type { Carries } from '../engine/item';
import type { PartRow, PortRow } from '../engine/part';
import type { LineReading } from '../engine/readings';
import { CELL, PART, bodyGap, type Point } from './geometry';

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

/** How near a ghost must be to a placed part to wire itself to it, in grid cells between their bodies. */
export const HOOKUP_REACH = 2;

/** The wire a part being placed would draw to a part already on the board: its port, and which of the new part's ports it joins. */
export interface Hookup extends PortRef {
  readonly ghostPort: string;
  /** The new part's port is an input (the wire runs from the placed part into it) or an output. */
  readonly ghostDir: 'in' | 'out';
}

/** A row's first output of each type: the main outcome. Its later outputs (failed, gave up) are left for the player to wire. */
function mainOutputs(ports: readonly PortRow[]): PortRow[] {
  const seen = new Set<Carries>();
  return ports.filter(p => p.dir === 'out' && !seen.has(p.carries) && seen.add(p.carries));
}

/**
 * The wire a new part of `kind` placed with its top-left corner at `at` draws by itself, or null.
 * A placed part within two cells of it, and not under it, counts when the two have exactly one pair of
 * ports to join: an output of one and an input of the other that carry the same thing, the output a
 * main outcome, and neither port wired already. A part that drops what it takes never wires itself, either way round. Of several such parts the nearest wins, the earlier
 * placed on a tie.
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
  const ghostIn = ghost.ports.filter(p => p.dir === 'in');
  let best: Hookup | null = null;
  let near = Infinity;
  for (const part of parts) {
    const row = rowOf(part.kind);
    const gap = bodyGap(at, part);
    const under = Math.abs(at.x - part.x) < PART.w && Math.abs(at.y - part.y) < PART.h;
    if (!row || row.drops || under || gap > HOOKUP_REACH * CELL || gap >= near) continue;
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
