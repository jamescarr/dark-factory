/**
 * Editing the factory on the canvas: select, move, wire, delete, pan and zoom. Every change to
 * the draft goes through `../sim/graph` and ends in `changed()`, which hands it to the game.
 */
import type { Game } from '../sim/game';
import { addNode, connect, disconnect, removeNode, type NodeKind, type Port } from '../sim/graph';
import { CELL, fitView, freeSpot, hitNode, hitPort, hitWire, nodeRect, overlaps, type Point, type View } from './geometry';

export type Selection = { node: string } | { wire: { from: string; port: Port } } | null;

export type Drag =
  | { kind: 'pan'; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; id: string; grabX: number; grabY: number; fromX: number; fromY: number }
  | { kind: 'wire'; from: string; port: Port };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export class Editor {
  view: View = { x: 0, y: 0, k: 1 };
  selection: Selection = null;
  /** Pointer position in world coordinates, while it is over the canvas. */
  hover: Point | null = null;
  drag: Drag | null = null;
  /** Bumped on every change to the draft, including each step of a move. */
  revision = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly game: Game,
    private readonly onChange: () => void,
    private readonly onSelect: () => void,
  ) {
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.move(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => {
      canvas.releasePointerCapture(e.pointerId);
      this.cancelDrag();
    });
    canvas.addEventListener('pointerleave', () => (this.hover = null));
    canvas.addEventListener('wheel', e => this.zoom(e), { passive: false });
    canvas.addEventListener('keydown', e => this.key(e));
  }

  /** The draft changed: tell the game and the panels. */
  changed(): void {
    this.revision++;
    this.onChange();
  }

  select(selection: Selection): void {
    this.selection = selection;
    this.onSelect();
  }

  /** Place a new part of `kind` in the free spot nearest the middle of the view and select it. */
  add(kind: NodeKind): void {
    const { k, x, y } = this.view;
    const centre = { x: x + this.canvas.clientWidth / (2 * k), y: y + this.canvas.clientHeight / (2 * k) };
    const spot = freeSpot(this.game.draft, centre);
    const node = addNode(this.game.draft, kind, spot.x, spot.y);
    this.select({ node: node.id });
    this.changed();
  }

  /** Centre the view on a part. */
  reveal(id: string): void {
    const node = this.game.draft.nodes.find(n => n.id === id);
    if (!node) return;
    const r = nodeRect(node);
    const k = this.view.k;
    this.view = { k, x: r.x + r.w / 2 - this.canvas.clientWidth / (2 * k), y: r.y + r.h / 2 - this.canvas.clientHeight / (2 * k) };
  }

  fit(): void {
    this.view = fitView(this.game.draft, this.canvas.clientWidth, this.canvas.clientHeight);
  }

  private screen(e: PointerEvent | WheelEvent): Point {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left - this.canvas.clientLeft, y: e.clientY - r.top - this.canvas.clientTop };
  }

  private world(s: Point): Point {
    return { x: s.x / this.view.k + this.view.x, y: s.y / this.view.k + this.view.y };
  }

  private down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.canvas.setPointerCapture(e.pointerId);
    const s = this.screen(e);
    const p = this.world(s);
    const draft = this.game.draft;
    const port = hitPort(draft, p);
    if (port) {
      this.drag = { kind: 'wire', from: port.node.id, port: port.port };
      return;
    }
    const node = hitNode(draft, p);
    if (node) {
      this.select({ node: node.id });
      this.drag = { kind: 'move', id: node.id, grabX: p.x - node.x * CELL, grabY: p.y - node.y * CELL, fromX: node.x, fromY: node.y };
      return;
    }
    const wire = hitWire(draft, p);
    if (wire) {
      this.select({ wire: { from: wire.from, port: wire.port } });
      return;
    }
    this.select(null);
    this.drag = { kind: 'pan', sx: s.x, sy: s.y, vx: this.view.x, vy: this.view.y };
  }

  private move(e: PointerEvent): void {
    const s = this.screen(e);
    const p = this.world(s);
    this.hover = p;
    const drag = this.drag;
    if (drag?.kind === 'pan') {
      this.view = { ...this.view, x: drag.vx - (s.x - drag.sx) / this.view.k, y: drag.vy - (s.y - drag.sy) / this.view.k };
      this.hover = this.world(s);
    } else if (drag?.kind === 'move') {
      const node = this.game.draft.nodes.find(n => n.id === drag.id);
      if (!node) return;
      const x = Math.round((p.x - drag.grabX) / CELL);
      const y = Math.round((p.y - drag.grabY) / CELL);
      if (x === node.x && y === node.y) return;
      node.x = x;
      node.y = y;
      this.revision++;
    }
  }

  private up(e: PointerEvent): void {
    this.canvas.releasePointerCapture(e.pointerId);
    const drag = this.drag;
    this.drag = null;
    if (drag?.kind === 'move') {
      const node = this.game.draft.nodes.find(n => n.id === drag.id);
      if (!node || (node.x === drag.fromX && node.y === drag.fromY)) return;
      if (overlaps(this.game.draft, node.id, node.x, node.y)) {
        node.x = drag.fromX;
        node.y = drag.fromY;
        this.revision++;
      } else this.changed();
    } else if (drag?.kind === 'wire') {
      const target = hitNode(this.game.draft, this.world(this.screen(e)));
      if (target && connect(this.game.draft, drag.from, drag.port, target.id)) this.changed();
    }
  }

  private cancelDrag(): void {
    const drag = this.drag;
    this.drag = null;
    if (drag?.kind !== 'move') return;
    const node = this.game.draft.nodes.find(n => n.id === drag.id);
    if (!node || (node.x === drag.fromX && node.y === drag.fromY)) return;
    node.x = drag.fromX;
    node.y = drag.fromY;
    this.revision++;
  }

  private zoom(e: WheelEvent): void {
    e.preventDefault();
    const s = this.screen(e);
    const p = this.world(s);
    const k = Math.max(0.4, Math.min(1.5, this.view.k * Math.exp(-e.deltaY * 0.0015)));
    this.view = { k, x: p.x - s.x / k, y: p.y - s.y / k };
  }

  private key(e: KeyboardEvent): void {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const draft = this.game.draft;
    const sel = this.selection;
    const arrow = ARROWS[e.key];
    if (arrow) {
      e.preventDefault();
      const node = sel && 'node' in sel ? draft.nodes.find(n => n.id === sel.node) : undefined;
      if (!node || overlaps(draft, node.id, node.x + arrow[0], node.y + arrow[1])) return;
      node.x += arrow[0];
      node.y += arrow[1];
      this.changed();
      return;
    }
    switch (e.key) {
      case 'Delete':
      case 'Backspace': {
        if (!sel) return;
        e.preventDefault();
        const removed = 'wire' in sel ? disconnect(draft, sel.wire.from, sel.wire.port) : removeNode(draft, sel.node);
        if (!removed) return;
        this.select(null);
        this.changed();
        return;
      }
      case '[':
      case ']': {
        const nodes = draft.nodes;
        const at = sel && 'node' in sel ? nodes.findIndex(n => n.id === sel.node) : -1;
        const next = e.key === ']' ? (at + 1) % nodes.length : at <= 0 ? nodes.length - 1 : at - 1;
        this.select({ node: nodes[next]!.id });
        return;
      }
      case 'f':
      case 'F':
        this.fit();
        return;
      case 'Escape':
        if (this.drag) this.cancelDrag();
        else if (sel) this.select(null);
        return;
    }
  }
}
