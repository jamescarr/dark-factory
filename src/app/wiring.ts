/** Which ports a wire may join, and what to call a part. No DOM. */
import type { Carries } from '../engine/item';
import type { PartRow } from '../engine/part';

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
