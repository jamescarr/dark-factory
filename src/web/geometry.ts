/** Where parts, ports and wires sit on the board, in world pixels. Pure functions, no DOM. */
import { KINDS, type FactoryGraph, type FactoryNode, type Port, type Wire } from '../sim/graph';

export const CELL = 24;
export const NODE_W = 168;
export const NODE_H = 120;
/** Straight run out of a port and into a part before a wire turns. */
export const STUB = 14;

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface View {
  /** World coordinates of the canvas's top-left corner. */
  x: number;
  y: number;
  /** Scale: screen pixels per world pixel. */
  k: number;
}

export function nodeRect(node: FactoryNode): Rect {
  return { x: node.x * CELL, y: node.y * CELL, w: NODE_W, h: NODE_H };
}

export function inPort(node: FactoryNode): Point {
  return { x: node.x * CELL, y: node.y * CELL + NODE_H / 2 };
}

export function outPort(node: FactoryNode, port: Port): Point {
  const dy = port === 'match' ? 40 : port === 'else' ? 80 : NODE_H / 2;
  return { x: node.x * CELL + NODE_W, y: node.y * CELL + dy };
}

export function wirePath(a: Point, b: Point): Point[] {
  return [a, { x: a.x + STUB, y: a.y }, { x: b.x - STUB, y: b.y }, b];
}

/** The path a wire is drawn along, or null when one of its ends is missing. */
export function wireRoute(graph: FactoryGraph, wire: Wire): Point[] | null {
  const a = graph.nodes.find(n => n.id === wire.from);
  const b = graph.nodes.find(n => n.id === wire.to);
  return a && b ? wirePath(outPort(a, wire.port), inPort(b)) : null;
}

const inside = (r: Rect, p: Point) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

function segmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** The output port within 10 px of `p`, topmost part first. */
export function hitPort(graph: FactoryGraph, p: Point): { node: FactoryNode; port: Port } | null {
  for (let i = graph.nodes.length - 1; i >= 0; i--) {
    const node = graph.nodes[i]!;
    for (const port of KINDS[node.kind].outputs) {
      const o = outPort(node, port);
      if (Math.hypot(o.x - p.x, o.y - p.y) <= 10) return { node, port };
    }
  }
  return null;
}

/** The topmost part under `p`: the last in array order, the one drawn last. */
export function hitNode(graph: FactoryGraph, p: Point): FactoryNode | null {
  for (let i = graph.nodes.length - 1; i >= 0; i--) if (inside(nodeRect(graph.nodes[i]!), p)) return graph.nodes[i]!;
  return null;
}

export function hitWire(graph: FactoryGraph, p: Point): Wire | null {
  for (const wire of graph.wires) {
    const path = wireRoute(graph, wire);
    if (!path) continue;
    for (let i = 1; i < path.length; i++) if (segmentDistance(p, path[i - 1]!, path[i]!) <= 5) return wire;
  }
  return null;
}

/** A part at cell (x, y), with a one-cell margin, would touch another part. */
export function overlaps(graph: FactoryGraph, id: string, x: number, y: number): boolean {
  const a = { x: (x - 1) * CELL, y: (y - 1) * CELL, w: NODE_W + 2 * CELL, h: NODE_H + 2 * CELL };
  return graph.nodes.some(n => {
    if (n.id === id) return false;
    const b = nodeRect(n);
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  });
}

/** The free cell whose part centre is nearest to world point `near`. */
export function freeSpot(graph: FactoryGraph, near: Point): Point {
  const cx = Math.round((near.x - NODE_W / 2) / CELL);
  const cy = Math.round((near.y - NODE_H / 2) / CELL);
  let best = { x: cx, y: cy };
  let bestD = Infinity;
  for (let dy = -40; dy <= 40; dy++) {
    for (let dx = -40; dx <= 40; dx++) {
      const d = dx * dx + dy * dy;
      if (d >= bestD || overlaps(graph, '', cx + dx, cy + dy)) continue;
      best = { x: cx + dx, y: cy + dy };
      bestD = d;
    }
  }
  return best;
}

/** A view that shows every part with a 48 px margin, centred, at no more than 1:1 and no less than 0.4. */
export function fitView(graph: FactoryGraph, width: number, height: number): View {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const node of graph.nodes) {
    const r = nodeRect(node);
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.w);
    y1 = Math.max(y1, r.y + r.h);
  }
  const margin = 48;
  const k = Math.max(0.4, Math.min(1, (width - 2 * margin) / (x1 - x0), (height - 2 * margin) / (y1 - y0)));
  return { x: (x0 + x1) / 2 - width / (2 * k), y: (y0 + y1) / 2 - height / (2 * k), k };
}
