/**
 * The board: the player's factory drawn on a canvas. A pure view of the draft layout (where parts
 * sit), the run (where items are) and the editor (view, selection, drag).
 * Parts are boxes, work items are squares coloured by class, rework travels back to its worker
 * on a dashed rail above the parts. Positions ease toward the slot the simulator says an item is in.
 */
import type { Game } from '../sim/game';
import { canConnect, envsOf, KINDS, nodeName, reachable, type FactoryNode, type NodeKind, type Port, type Wire } from '../sim/graph';
import { TUNING, type WorkClass } from '../sim/model';
import { minutes } from '../sim/report';
import { DEFAULT_ECONOMY, type Item, type Lane, type Sim } from '../sim/sim';
import type { Editor } from './editor';
import { CELL, hitNode, inPort, nodeRect, outPort, wirePath, wireRoute, type Point, type Rect } from './geometry';

export const COLORS = {
  paper: '#0e0e18',
  panel: '#12121e',
  ink: '#f2f6ff',
  text: '#cfd6e6',
  muted: '#9aa3b5',
  accent: '#00f0ff',
  env: '#ffe600',
  green: '#00ff9c',
  red: '#ff3355',
  amber: '#ffb000',
};

export const CLASS_COLORS: Record<WorkClass, string> = {
  feature: '#00f0ff',
  infra: '#ff8a00',
  dependency: '#a36bff',
  test: '#ff00e6',
  docs: '#cfd6e6',
  incident: '#ff3355',
};

export const MONO = '"JetBrains Mono", monospace';
export const CAPS = '"Share Tech Mono", monospace';
const SQ = 8;
const PITCH = 11;
const COLS = 13;
const ROW_PITCH = 13;
const EMPTY_LANE: Lane = { queue: [], active: [] };
const LIGHT_COLORS = { working: COLORS.green, starved: '#3a3f4f', blocked: COLORS.red, paused: COLORS.amber };
/** Which kinds show a queue grid and which show active rows with progress bars. */
const AREAS: Record<NodeKind, { queue: boolean; active: boolean }> = {
  backlog: { queue: true, active: false },
  work: { queue: false, active: true },
  router: { queue: false, active: false },
  checks: { queue: true, active: true },
  ci: { queue: false, active: true },
  review: { queue: true, active: true },
  human: { queue: true, active: true },
  merge: { queue: true, active: true },
};

export type Light = 'working' | 'starved' | 'blocked' | 'paused';

interface Sprite {
  x: number;
  y: number;
  /** Id of the part whose slot it last headed for; 'blocked' for the blocked tray. */
  node: string;
  /** Waypoints before the slot: a wire route or the rework rail. */
  via: Point[];
  alpha: number;
  item: Item;
  /** Seconds since it left the line (merged or dropped), for the exit animation. */
  gone: number;
  /** Frame it last had a slot. */
  seen: number;
}

interface Target {
  x: number;
  y: number;
  node: string;
}

interface Bar {
  x: number;
  y: number;
  frac: number;
  color: string;
  label: string;
  labelColor: string;
}

/** Stable row assignment, so an item keeps its row while it is in a part. */
class Rows {
  private readonly rows = new Map<number, number>();
  sync(ids: readonly number[]): Map<number, number> {
    const keep = new Set(ids);
    for (const id of this.rows.keys()) if (!keep.has(id)) this.rows.delete(id);
    const used = new Set(this.rows.values());
    for (const id of ids) {
      if (this.rows.has(id)) continue;
      let r = 0;
      while (used.has(r)) r++;
      this.rows.set(id, r);
      used.add(r);
    }
    return this.rows;
  }
}

export interface StationStat {
  busy: number;
  ticks: number;
}

export class Board {
  private readonly ctx: CanvasRenderingContext2D;
  private dpr = 1;
  private width = 0;
  private height = 0;
  private frameNo = 0;
  private readonly sprites = new Map<number, Sprite>();
  private readonly rows = new Map<string, Rows>();
  private flash = 0;
  private lastRed = false;
  private shiftSeen = -1;
  private arrivedBase = 0;
  /** Capacity-minutes used per part this shift, by node id, for utilization on hover. */
  readonly util: Record<string, StationStat> = {};
  private simSeen: Sim | null = null;
  private revisionSeen = -1;
  // Derived from the draft, recomputed when the editor's revision changes.
  private byId = new Map<string, FactoryNode>();
  private live = new Set<string>();
  private flagged = new Set<string>();
  private names = new Map<string, string>();
  private wires: { wire: Wire; path: Point[] }[] = [];
  private rails: Point[][] = [];
  // Rebuilt every frame from the run.
  private readonly targets = new Map<Item, Target>();
  private bars: Bar[] = [];
  private overflow: { x: number; y: number; n: number }[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly game: Game,
    private readonly editor: Editor,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    this.ctx = ctx;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
  }

  private resize(): void {
    this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    this.width = this.canvas.clientWidth;
    this.height = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  resetUtilization(): void {
    for (const k of Object.keys(this.util)) delete this.util[k];
  }

  private lane(id: string): Lane {
    return this.game.sim.lanes.get(id) ?? EMPTY_LANE;
  }

  /** Called once per simulated minute, after the step. */
  sample(): void {
    const s = this.game.sim;
    const wip = s.plan.backlog.wip;
    // Share of each part's capacity in use this minute. CI and review agents scale out, so for
    // them it is whether anything ran.
    const add = (id: string, frac: number) => {
      const u = (this.util[id] ??= { busy: 0, ticks: 0 });
      u.ticks++;
      u.busy += Math.min(1, frac);
    };
    for (const n of s.plan.of('work')) add(n.id, s.workerPaused(n.id) ? 0 : this.lane(n.id).active.length / wip);
    for (const n of s.plan.of('checks')) add(n.id, this.lane(n.id).active.length / envsOf(n, wip));
    for (const n of s.plan.of('ci')) add(n.id, this.lane(n.id).active.length > 0 ? 1 : 0);
    for (const n of s.plan.of('review')) add(n.id, this.lane(n.id).active.length > 0 ? 1 : 0);
    for (const n of s.plan.of('human')) add(n.id, s.humanActive ? 1 : 0);
    add(s.plan.merge.id, s.mergeActive ? 1 : 0);
  }

  light(node: FactoryNode): Light | null {
    const s = this.game.sim;
    const lane = this.lane(node.id);
    switch (node.kind) {
      case 'backlog':
        if (s.backlog.length === 0) return 'starved';
        return s.inFlight >= node.wip ? 'blocked' : 'working';
      case 'work':
        if (lane.active.length === 0) return 'starved';
        return s.workerPaused(node.id) ? 'paused' : 'working';
      case 'checks':
      case 'ci':
        return lane.active.length > 0 ? 'working' : 'starved';
      case 'review':
        if (lane.active.length > 0) return 'working';
        return lane.queue.length > 0 ? 'paused' : 'starved';
      case 'human':
        if (s.humanActive) return 'working';
        return s.outOfAttention ? 'paused' : 'starved';
      case 'merge':
        if (s.mergeActive) return 'working';
        return s.mergeQueue.length > 0 && s.mainRed ? 'blocked' : 'starved';
      case 'router':
        return null;
    }
  }

  private queueDepth(node: FactoryNode): number {
    const s = this.game.sim;
    switch (node.kind) {
      case 'backlog':
        return s.backlog.length;
      case 'human':
        return s.humanQueue.reduce((n, t) => n + (t.kind === 'review' ? 1 : 0), 0);
      case 'merge':
        return s.mergeQueue.length;
      default:
        return this.lane(node.id).queue.length;
    }
  }

  /** The part or item under the pointer, as lines of text, or null. */
  private tooltip(): string[] | null {
    const h = this.editor.hover;
    if (!h || this.editor.drag) return null;
    for (const sp of this.sprites.values()) {
      if (sp.gone > 0 || h.x < sp.x - 2 || h.x > sp.x + SQ + 2 || h.y < sp.y - 2 || h.y > sp.y + SQ + 2) continue;
      const it = sp.item;
      const at = this.names.get(it.at) ?? it.place;
      const lines = [`#${it.id} ${it.spec.cls}, size ${it.spec.size}`, `at ${at}${it.active ? '' : ' (waiting)'}`];
      if (it.attempt > 0) lines.push(`rework round ${it.attempt}`);
      if (it.rebases > 0) lines.push(`rebased ${it.rebases}x`);
      if (it.place === 'blocked') lines.push(`blocked: ${it.blockedReason}`);
      if (it.urgent) lines.push(it.fixFor ? `fix for red main (#${it.fixFor})` : 'incident follow-up');
      return lines;
    }
    const node = hitNode(this.game.draft, h);
    if (!node) return null;
    const lines = [this.names.get(node.id) ?? node.id];
    if (!this.live.has(node.id)) return [...lines, 'not connected: nothing reaches it from BACKLOG'];
    const light = this.light(node);
    if (light) lines.push(`light: ${light}`);
    const u = this.util[node.id];
    if (u && u.ticks > 0) lines.push(`utilization this shift: ${Math.round((100 * u.busy) / u.ticks)}%`);
    if (AREAS[node.kind].queue) lines.push(`queue depth: ${this.queueDepth(node)}`);
    return lines;
  }

  // ---------- derived layout ----------

  private recache(): void {
    this.revisionSeen = this.editor.revision;
    const draft = this.game.draft;
    this.byId = new Map(draft.nodes.map(n => [n.id, n]));
    this.live = reachable(draft);
    this.flagged = new Set(this.game.problems.map(p => p.node));
    this.names = new Map(draft.nodes.map(n => [n.id, nodeName(draft, n.id)]));
    this.wires = [];
    const out = new Map<string, string[]>();
    for (const wire of draft.wires) {
      const path = wireRoute(draft, wire);
      if (path) this.wires.push({ wire, path });
      out.set(wire.from, [...(out.get(wire.from) ?? []), wire.to]);
    }
    // A caught change goes back to the worker that built it: a rail from every live gate or
    // merge to every live worker upstream of it.
    this.rails = [];
    for (const worker of draft.nodes) {
      if (worker.kind !== 'work' || !this.live.has(worker.id)) continue;
      const seen = new Set<string>();
      const stack = [worker.id];
      while (stack.length > 0) {
        for (const to of out.get(stack.pop()!) ?? []) {
          if (seen.has(to)) continue;
          seen.add(to);
          stack.push(to);
        }
      }
      const b = nodeRect(worker);
      for (const id of seen) {
        const gate = this.byId.get(id)!;
        if (gate.kind === 'work' || gate.kind === 'router' || gate.kind === 'backlog' || !this.live.has(id)) continue;
        const a = nodeRect(gate);
        const railY = Math.min(a.y, b.y) - 16;
        this.rails.push([
          { x: a.x + a.w / 2, y: a.y },
          { x: a.x + a.w / 2, y: railY },
          { x: b.x + b.w / 2, y: railY },
          { x: b.x + b.w / 2, y: b.y },
        ]);
      }
    }
  }

  /** Where every item in the run goes this frame: a queue slot, an active row, or the blocked tray. */
  private layout(): void {
    const s = this.game.sim;
    this.targets.clear();
    this.bars = [];
    this.overflow = [];
    const backlog = this.byId.get(s.plan.backlog.id);
    if (backlog) this.queueGrid(s.backlog, backlog);
    for (const [id, lane] of s.lanes) {
      const node = this.byId.get(id);
      if (!node) continue;
      if (AREAS[node.kind].queue) this.queueGrid(lane.queue, node);
      this.activeRows(node, lane.active);
    }
    const humanId = s.plan.of('human')[0]?.id;
    const human = humanId === undefined ? undefined : this.byId.get(humanId);
    if (human) {
      this.queueGrid(
        s.humanQueue.filter(t => t.kind === 'review').map(t => t.item),
        human,
      );
      this.activeRows(human, s.humanActive?.kind === 'review' ? [s.humanActive.item] : []);
    }
    const merge = this.byId.get(s.plan.merge.id);
    if (merge) {
      this.queueGrid(s.mergeQueue, merge);
      this.activeRows(merge, s.mergeActive ? [s.mergeActive] : []);
    }
    if (backlog) {
      const r = nodeRect(backlog);
      this.grid(s.blocked, r.x + 10, r.y + r.h + 24, 1, 'blocked', r.x + r.w - 6);
    }
  }

  private queueGrid(items: readonly Item[], node: FactoryNode): void {
    const r = nodeRect(node);
    this.grid(items, r.x + 10, r.y + 26, AREAS[node.kind].active ? 2 : 6, node.id, r.x + r.w - 6);
  }

  /** Items in slots, row by row; past the last slot they share it, and +N says how many more. */
  private grid(items: readonly Item[], x0: number, y0: number, rows: number, node: string, right: number): void {
    const cap = COLS * rows;
    for (let i = 0; i < items.length; i++) {
      const slot = Math.min(i, cap - 1);
      this.targets.set(items[i]!, { x: x0 + (slot % COLS) * PITCH, y: y0 + Math.floor(slot / COLS) * PITCH, node });
    }
    if (items.length > cap) this.overflow.push({ x: right, y: y0 + (rows - 1) * PITCH + SQ, n: items.length - cap });
  }

  private activeRows(node: FactoryNode, items: readonly Item[]): void {
    const r = nodeRect(node);
    const hasQueue = AREAS[node.kind].queue;
    const top = r.y + (hasQueue ? 54 : 26);
    const max = hasQueue ? 3 : 5;
    let rows = this.rows.get(node.id);
    if (!rows) this.rows.set(node.id, (rows = new Rows()));
    const assigned = rows.sync(items.map(i => i.id));
    const paused = node.kind === 'work' && this.game.sim.workerPaused(node.id);
    let shared = 0;
    for (const it of items) {
      const row = Math.min(max - 1, assigned.get(it.id) ?? 0);
      if (row === max - 1) shared++;
      const y = top + row * ROW_PITCH;
      this.targets.set(it, { x: r.x + 10, y, node: node.id });
      const color = paused ? COLORS.amber : node.kind === 'checks' ? COLORS.env : node.kind === 'ci' ? COLORS.green : COLORS.accent;
      const label = node.kind === 'work' ? (paused ? 'paused' : it.workTask) : node.kind === 'human' ? 'review' : '';
      this.bars.push({ x: r.x + 24, y: y + 2, frac: 1 - it.left / it.total, color, label, labelColor: paused ? COLORS.amber : COLORS.muted });
    }
    if (shared > 1) this.overflow.push({ x: r.x + r.w - 6, y: top + (max - 1) * ROW_PITCH + SQ, n: shared - 1 });
  }

  // ---------- drawing ----------

  /** Advance sprites by dt seconds at the given sim speed and draw one frame. */
  draw(dt: number, speed: number): void {
    const s = this.game.sim;
    this.frameNo++;
    if (s !== this.simSeen) {
      this.simSeen = s;
      this.sprites.clear();
      this.rows.clear();
      this.resetUtilization();
      this.shiftSeen = -1;
      this.lastRed = s.mainRed;
    }
    if (this.editor.revision !== this.revisionSeen) this.recache();
    if (s.shift !== this.shiftSeen) {
      // Demanded arrivals so far this shift, so "in today" is right after a reload too.
      this.shiftSeen = s.shift;
      const start = s.shift * TUNING.shiftMinutes;
      let today = 0;
      for (const it of s.items.values()) if (it.demanded && it.openedAt >= start) today++;
      this.arrivedBase = s.totals.demandedArrived - today;
    }
    if (s.mainRed && !this.lastRed) this.flash = 0.5;
    this.lastRed = s.mainRed;
    this.flash = Math.max(0, this.flash - dt);

    const ctx = this.ctx;
    const d = this.dpr;
    const { x, y, k } = this.editor.view;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, this.width, this.height);
    ctx.setTransform(d * k, 0, 0, d * k, -x * d * k, -y * d * k);
    this.drawGrid();
    this.drawRails();
    this.drawWires();
    this.layout();
    for (const node of this.game.draft.nodes) this.drawPart(node);
    this.drawBlockedTray();
    this.drawBars();
    this.drawWireDrag();
    this.moveSprites(dt, speed);
    this.drawSprites();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    this.drawStatus();
    this.drawTooltip();
  }

  private drawGrid(): void {
    const ctx = this.ctx;
    const { x, y, k } = this.editor.view;
    const x1 = x + this.width / k;
    const y1 = y + this.height / k;
    ctx.strokeStyle = 'rgba(0,240,255,0.04)';
    ctx.lineWidth = 1 / k;
    ctx.beginPath();
    for (let gx = Math.floor(x / CELL) * CELL; gx <= x1; gx += CELL) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y1);
    }
    for (let gy = Math.floor(y / CELL) * CELL; gy <= y1; gy += CELL) {
      ctx.moveTo(x, gy);
      ctx.lineTo(x1, gy);
    }
    ctx.stroke();
  }

  private polyline(path: readonly Point[]): void {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.moveTo(path[0]!.x, path[0]!.y);
    for (let i = 1; i < path.length; i++) ctx.lineTo(path[i]!.x, path[i]!.y);
    ctx.stroke();
  }

  private drawRails(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,51,85,0.35)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const rail of this.rails) this.polyline(rail);
    ctx.setLineDash([]);
  }

  private drawWires(): void {
    const ctx = this.ctx;
    const sel = this.editor.selection;
    for (const { wire, path } of this.wires) {
      const selected = !!sel && 'wire' in sel && sel.wire.from === wire.from && sel.wire.port === wire.port;
      const color = selected ? COLORS.env : 'rgba(0,240,255,0.45)';
      ctx.globalAlpha = this.live.has(wire.from) ? 1 : 0.3;
      ctx.strokeStyle = color;
      ctx.lineWidth = selected ? 2 : 1.5;
      this.polyline(path);
      const end = path[path.length - 1]!;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(end.x - 3, end.y);
      ctx.lineTo(end.x - 10, end.y - 4);
      ctx.lineTo(end.x - 10, end.y + 4);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  private drawPart(node: FactoryNode): void {
    const ctx = this.ctx;
    const s = this.game.sim;
    const r = nodeRect(node);
    const live = this.live.has(node.id);
    const flagged = this.flagged.has(node.id);
    const red = node.kind === 'merge' && live && s.mainRed;
    ctx.globalAlpha = live ? 1 : 0.45;
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = flagged || red ? COLORS.red : 'rgba(0,240,255,0.28)';
    ctx.lineWidth = 1;
    if (!live) ctx.setLineDash([4, 3]);
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    ctx.setLineDash([]);
    this.text(this.names.get(node.id) ?? node.id, r.x + 8, r.y + 16, COLORS.text, `12px ${CAPS}`);

    const sel = this.editor.selection;
    if (sel && 'node' in sel && sel.node === node.id) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = COLORS.env;
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
      ctx.globalAlpha = live ? 1 : 0.45;
    }
    if (red && this.flash > 0) {
      ctx.strokeStyle = COLORS.red;
      ctx.lineWidth = 1;
      ctx.globalAlpha = this.flash * 2;
      ctx.strokeRect(r.x - 5.5, r.y - 5.5, r.w + 11, r.h + 11);
      ctx.globalAlpha = 1;
    }
    this.drawPorts(node, r);
    if (!live) {
      this.text('not connected', r.x + 8, r.y + r.h - 8);
      ctx.globalAlpha = 1;
      return;
    }
    const light = this.light(node);
    if (light) {
      ctx.fillStyle = LIGHT_COLORS[light];
      ctx.beginPath();
      ctx.arc(r.x + r.w - 12, r.y + 12, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (flagged) this.text('!', r.x + r.w - 24, r.y + 16, COLORS.red, `600 13px ${MONO}`, 'center');
    this.drawFooter(node, r);
  }

  private drawPorts(node: FactoryNode, r: Rect): void {
    const ctx = this.ctx;
    const h = this.editor.drag ? null : this.editor.hover;
    if (KINDS[node.kind].input) {
      const p = inPort(node);
      ctx.fillStyle = COLORS.panel;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
      ctx.strokeStyle = 'rgba(0,240,255,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - 3, p.y - 3, 6, 6);
    }
    for (const port of KINDS[node.kind].outputs) {
      const p = outPort(node, port);
      const wired = this.wires.some(w => w.wire.from === node.id && w.wire.port === port);
      ctx.fillStyle = wired ? COLORS.accent : COLORS.amber;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      if (h && Math.hypot(h.x - p.x, h.y - p.y) <= 10) {
        ctx.strokeStyle = COLORS.env;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (node.kind === 'router') this.text(port, r.x + r.w - 10, p.y + 4, COLORS.muted, `10px ${MONO}`, 'right');
    }
  }

  private drawFooter(node: FactoryNode, r: Rect): void {
    const s = this.game.sim;
    const fy = r.y + r.h - 8;
    const lane = this.lane(node.id);
    switch (node.kind) {
      case 'backlog': {
        const full = s.inFlight >= node.wip;
        this.text(`WIP ${s.inFlight}/${node.wip} · ${s.totals.demandedArrived - this.arrivedBase} in today`, r.x + 8, fy, full ? COLORS.amber : COLORS.muted);
        return;
      }
      case 'work':
        this.text(`${node.tier} model · retry ${node.retryCap}`, r.x + 8, fy);
        return;
      case 'checks': {
        const wip = this.game.draft.nodes.find(n => n.kind === 'backlog');
        const envs = envsOf(node, wip?.kind === 'backlog' ? wip.wip : 1);
        this.text(`${envs} env${envs === 1 ? '' : 's'} · ${lane.queue.length} queued`, r.x + 8, fy, COLORS.env);
        return;
      }
      case 'ci':
        this.text(`${lane.active.length} running`, r.x + 8, fy);
        return;
      case 'review':
        this.text(node.voting ? '3 reviewers vote' : 'single reviewer', r.x + 8, fy);
        return;
      case 'human': {
        const cap = s.current.attentionCap;
        const out = s.attention <= 0;
        this.bar(r.x + 8, r.y + r.h - 26, r.w - 16, cap > 0 ? s.attention / cap : 0, out ? COLORS.red : COLORS.amber);
        this.text(`${Math.max(0, s.attention).toFixed(1)} of ${cap.toFixed(0)} left`, r.x + 8, fy, out ? COLORS.red : COLORS.muted);
        return;
      }
      case 'merge':
        if (s.mainRed) this.text(`main RED ${minutes(s.current.redMinutes)} · held`, r.x + 8, fy, COLORS.red);
        else this.text(`main green · ${s.totals.merged} merged`, r.x + 8, fy, COLORS.green);
        return;
      case 'router': {
        const joined = node.classes.join(', ');
        const matched = node.classes.length === 0 ? 'nothing' : joined.length > 20 ? `${node.classes.length} classes` : joined;
        const port = (p: Port) => outPort(node, p).y;
        this.text(matched, r.x + r.w - 10, port('match') - 8, COLORS.text, `11px ${MONO}`, 'right');
        this.text('everything else', r.x + r.w - 10, port('else') - 8, COLORS.text, `11px ${MONO}`, 'right');
        return;
      }
    }
  }

  private drawBlockedTray(): void {
    const backlog = this.byId.get(this.game.sim.plan.backlog.id);
    if (!backlog) return;
    const ctx = this.ctx;
    const r = nodeRect(backlog);
    const n = this.game.sim.blocked.length;
    ctx.strokeStyle = n ? 'rgba(255,51,85,0.6)' : 'rgba(255,51,85,0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(r.x + 0.5, r.y + r.h + 6.5, r.w - 1, 33);
    ctx.setLineDash([]);
    this.text(`BLOCKED ${n} · NEEDS YOU`, r.x + 8, r.y + r.h + 19, n ? COLORS.red : COLORS.muted, `10px ${CAPS}`);
  }

  private drawBars(): void {
    for (const b of this.bars) {
      this.bar(b.x, b.y, 84, b.frac, b.color);
      if (b.label) this.text(b.label, b.x + 90, b.y + 5, b.labelColor, `10px ${MONO}`);
    }
    for (const o of this.overflow) {
      this.ctx.fillStyle = COLORS.panel;
      this.ctx.fillRect(o.x - 22, o.y - 9, 22, 11);
      this.text(`+${o.n}`, o.x, o.y, COLORS.text, `10px ${MONO}`, 'right');
    }
  }

  private drawWireDrag(): void {
    const drag = this.editor.drag;
    const h = this.editor.hover;
    if (drag?.kind !== 'wire' || !h) return;
    const from = this.byId.get(drag.from);
    if (!from) return;
    const ctx = this.ctx;
    const a = outPort(from, drag.port);
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    this.polyline([a, h]);
    ctx.setLineDash([]);
    const target = hitNode(this.game.draft, h);
    if (target && canConnect(this.game.draft, drag.from, drag.port, target.id)) {
      const r = nodeRect(target);
      ctx.lineWidth = 2;
      ctx.strokeRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6);
    }
  }

  private bar(x: number, y: number, w: number, frac: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(207,214,230,0.08)';
    ctx.fillRect(x, y, w, 4);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, 4);
  }

  private text(t: string, x: number, y: number, color = COLORS.muted, font = `11px ${MONO}`, align: CanvasTextAlign = 'left'): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.textAlign = align;
    ctx.fillText(t, x, y);
  }

  /**
   * How a square gets from the part it was at to its new one: along the wires when the run's
   * layout leads there (through routers, and through reviews a rebased change skips), else up
   * to the rail, along it and down (rework, rebases, blocks, unblocks, evictions).
   */
  private route(sp: Sprite, to: Target): Point[] {
    const s = this.game.sim;
    const plan = s.plan;
    if (sp.node !== 'blocked' && to.node !== 'blocked') {
      const path: Point[] = [];
      let id = sp.node;
      for (let hop = 0; hop < 16; hop++) {
        const node = plan.nodes.get(id);
        if (!node) break;
        const port: Port = node.kind === 'router' ? (node.classes.includes(sp.item.spec.cls) ? 'match' : 'else') : 'out';
        const next = plan.next(id, port);
        const a = this.byId.get(id);
        const b = next === undefined ? undefined : this.byId.get(next);
        if (!a || !b || next === undefined) break;
        for (const p of wirePath(outPort(a, port), inPort(b))) path.push({ x: p.x - SQ / 2, y: p.y - SQ / 2 });
        if (next === to.node) return path;
        const kind = plan.nodes.get(next)!.kind;
        if (kind !== 'router' && kind !== 'review' && kind !== 'human') break;
        id = next;
      }
    }
    const tops: number[] = [];
    for (const id of [sp.node, to.node]) {
      const node = this.byId.get(id === 'blocked' ? plan.backlog.id : id);
      if (node) tops.push(node.y * CELL);
    }
    const railY = Math.min(...tops) - 16;
    return [
      { x: sp.x, y: railY },
      { x: to.x, y: railY },
    ];
  }

  private moveSprites(dt: number, speed: number): void {
    const s = this.game.sim;
    const v = 260 + 70 * speed;
    const backlog = this.byId.get(s.plan.backlog.id);
    for (const [item, t] of this.targets) {
      let sp = this.sprites.get(item.id);
      if (!sp) {
        const start = backlog ? inPort(backlog) : t;
        sp = { x: start.x, y: start.y - SQ / 2, node: s.plan.backlog.id, via: [], alpha: 0, item, gone: 0, seen: 0 };
        this.sprites.set(item.id, sp);
      }
      sp.seen = this.frameNo;
      if (sp.node !== t.node) {
        sp.via = this.route(sp, t);
        sp.node = t.node;
      }
      sp.alpha = Math.min(1, sp.alpha + dt * 4);
      const moving = sp;
      step(sp, sp.via[0] ?? t, v * dt, () => moving.via.shift());
    }
    const merge = this.byId.get(s.plan.merge.id);
    for (const [id, sp] of this.sprites) {
      if (sp.seen === this.frameNo) continue;
      const place = sp.item.place;
      // Still on the line but at a part the draft no longer shows: stay put.
      if (place !== 'merged' && place !== 'dropped') continue;
      sp.gone += dt;
      if (place === 'merged' && merge) {
        // Off the merge part's right edge into main, then gone.
        const r = nodeRect(merge);
        step(sp, { x: r.x + r.w + 30, y: sp.y }, v * dt * 0.8, () => undefined);
        sp.alpha = Math.max(0, 1 - Math.max(0, sp.gone - 0.4) * 2);
      } else {
        sp.alpha = Math.max(0, 1 - sp.gone * 2);
      }
      if (sp.alpha <= 0) this.sprites.delete(id);
    }
  }

  private drawSprites(): void {
    const ctx = this.ctx;
    const now = this.game.sim.t;
    const staleAge = DEFAULT_ECONOMY.staleAgeMinutes;
    for (const sp of this.sprites.values()) {
      const it = sp.item;
      const waiting = it.place === 'backlog' || it.place === 'blocked';
      const color = waiting && now - it.openedAt > staleAge ? COLORS.amber : CLASS_COLORS[it.spec.cls];
      ctx.globalAlpha = sp.alpha;
      if (sp.via.length > 0) {
        ctx.fillStyle = color;
        ctx.globalAlpha = sp.alpha * 0.22;
        ctx.fillRect(sp.x - 1, sp.y - 1, SQ + 2, SQ + 2);
        ctx.globalAlpha = sp.alpha;
      }
      const hollow = !it.active && it.place !== 'blocked';
      if (hollow && it.place !== 'merged') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sp.x + 0.75, sp.y + 0.75, SQ - 1.5, SQ - 1.5);
      } else {
        ctx.fillStyle = it.place === 'blocked' && color !== COLORS.amber ? COLORS.red : color;
        ctx.fillRect(sp.x, sp.y, SQ, SQ);
      }
      if (it.attempt > 0 && it.place !== 'merged') {
        ctx.fillStyle = COLORS.red;
        ctx.fillRect(sp.x + SQ - 2, sp.y - 2, 3, 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** What the one human is doing; incidents and unblocks need you whether or not HUMAN REVIEW is placed. */
  private drawStatus(): void {
    const s = this.game.sim;
    const task = s.humanActive;
    let status = 'idle';
    let color = COLORS.muted;
    if (task) {
      status = task.kind === 'review' ? `reviewing #${task.item.id}` : task.kind === 'unblock' ? `unblocking #${task.item.id}` : `INCIDENT #${task.item.id}`;
      color = task.kind === 'incident' ? COLORS.red : COLORS.text;
    } else if (s.outOfAttention) {
      status = 'out of attention';
      color = COLORS.amber;
    }
    const prefix = 'YOU · ';
    this.text(prefix, 10, 18, COLORS.muted, `11px ${MONO}`);
    this.text(status, 10 + this.ctx.measureText(prefix).width, 18, color, `11px ${MONO}`);
  }

  private drawTooltip(): void {
    const lines = this.tooltip();
    const h = this.editor.hover;
    if (!lines || !h) return;
    const { x: vx, y: vy, k } = this.editor.view;
    const ctx = this.ctx;
    ctx.font = `11px ${MONO}`;
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 16;
    const hh = lines.length * 15 + 10;
    const x = Math.max(4, Math.min(this.width - w - 4, (h.x - vx) * k + 14));
    const y = Math.max(4, Math.min(this.height - hh - 4, (h.y - vy) * k + 14));
    ctx.fillStyle = 'rgba(5,5,8,0.94)';
    ctx.fillRect(x, y, w, hh);
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1);
    lines.forEach((l, i) => this.text(l, x + 8, y + 18 + i * 15, i === 0 ? COLORS.ink : COLORS.text));
  }
}

function step(sp: Sprite, to: Point, maxDist: number, arrived: () => void): void {
  const dx = to.x - sp.x;
  const dy = to.y - sp.y;
  const d = Math.hypot(dx, dy);
  if (d <= maxDist) {
    sp.x = to.x;
    sp.y = to.y;
    arrived();
    return;
  }
  sp.x += (dx / d) * maxDist;
  sp.y += (dy / d) * maxDist;
}
