/**
 * The board: one fixed factory drawn on a canvas, a pure view of the simulator's state.
 * Stations are boxes, work items are squares coloured by class, rework travels back on a rail
 * above the line. Positions ease toward the slot the simulator says an item is in.
 */
import { envCount, type WorkClass } from '../sim/model';
import type { Item, Sim, StationId } from '../sim/sim';

export const W = 1120;
export const H = 470;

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
const RAIL_Y = 34;
const TOP = 62;
const BOTTOM = 372;

export type Light = 'working' | 'starved' | 'blocked' | 'paused';
type Box = { x: number; y: number; w: number; h: number };
export type StationKey = StationId | 'intake' | 'main';

export const STATIONS: { key: StationKey; label: string; box: Box }[] = [
  { key: 'intake', label: 'INTAKE', box: { x: 12, y: TOP, w: 62, h: BOTTOM - TOP } },
  { key: 'backlog', label: 'BACKLOG', box: { x: 86, y: TOP, w: 134, h: BOTTOM - TOP } },
  { key: 'work', label: 'WORKERS', box: { x: 236, y: TOP, w: 160, h: BOTTOM - TOP } },
  { key: 'checks', label: 'CHECKS', box: { x: 412, y: TOP, w: 120, h: BOTTOM - TOP } },
  { key: 'ci', label: 'CI', box: { x: 548, y: TOP, w: 104, h: BOTTOM - TOP } },
  { key: 'review', label: 'REVIEW AGENT', box: { x: 668, y: TOP, w: 112, h: BOTTOM - TOP } },
  { key: 'human', label: 'HUMAN REVIEW', box: { x: 796, y: TOP, w: 120, h: BOTTOM - TOP } },
  { key: 'merge', label: 'MERGE', box: { x: 932, y: TOP, w: 76, h: BOTTOM - TOP } },
  { key: 'main', label: 'MAIN', box: { x: 1024, y: TOP, w: 84, h: BOTTOM - TOP } },
];
const BOX = Object.fromEntries(STATIONS.map(s => [s.key, s.box])) as Record<StationKey, Box>;
const BLOCKED_BOX: Box = { x: 236, y: 390, w: 160, h: 66 };
const ROW_H = 30;
const MAX_ROWS = 9;

interface Sprite {
  x: number;
  y: number;
  place: string;
  /** Waypoints before the slot: the rework rail. */
  via: { x: number; y: number }[];
  alpha: number;
  item: Item;
  /** Seconds since it left the line (merged or dropped), for the exit animation. */
  gone: number;
}

/** Stable row assignment, so an item keeps its row while it is in a station. */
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
  private readonly sprites = new Map<number, Sprite>();
  private readonly rows: Record<'work' | 'checks' | 'ci' | 'review', Rows> = {
    work: new Rows(),
    checks: new Rows(),
    ci: new Rows(),
    review: new Rows(),
  };
  private flash = 0;
  private lastRed = false;
  private shiftSeen = -1;
  private arrivedBase = 0;
  /** Capacity-minutes used per station this shift, for utilization on hover. */
  readonly util: Record<string, StationStat> = {};
  hover: { x: number; y: number } | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private sim: Sim,
  ) {
    const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    ctx.scale(dpr, dpr);
    this.ctx = ctx;
  }

  reset(sim: Sim): void {
    this.sim = sim;
    this.sprites.clear();
    this.shiftSeen = -1;
    this.resetUtilization();
  }

  resetUtilization(): void {
    for (const k of Object.keys(this.util)) delete this.util[k];
  }

  /** Called once per simulated minute, after the step. */
  sample(): void {
    const s = this.sim;
    // Share of each station's capacity in use this minute. CI and the review agent scale out,
    // so for them it is whether anything ran.
    const used: Record<string, number> = {
      work: s.workerPaused() ? 0 : s.working.length / s.config.wip,
      checks: s.checksActive.length / envCount(s.config),
      ci: s.ciActive.length > 0 ? 1 : 0,
      review: s.reviewActive.length > 0 ? 1 : 0,
      human: s.humanActive ? 1 : 0,
      merge: s.mergeActive ? 1 : 0,
    };
    for (const [k, frac] of Object.entries(used)) {
      const u = (this.util[k] ??= { busy: 0, ticks: 0 });
      u.ticks++;
      u.busy += Math.min(1, frac);
    }
  }

  light(key: StationKey): Light {
    const s = this.sim;
    switch (key) {
      case 'backlog':
        if (s.backlog.length === 0) return 'starved';
        return s.inFlight >= s.config.wip ? 'blocked' : 'working';
      case 'work':
        if (s.working.length === 0) return 'starved';
        return s.workerPaused() ? 'paused' : 'working';
      case 'checks':
        return s.checksActive.length > 0 ? 'working' : 'starved';
      case 'ci':
        return s.ciActive.length > 0 ? 'working' : 'starved';
      case 'review':
        if (s.reviewActive.length > 0) return 'working';
        return s.reviewQueue.length > 0 ? 'paused' : 'starved';
      case 'human':
        if (s.humanActive) return 'working';
        return s.outOfAttention ? 'paused' : 'starved';
      case 'merge':
        if (s.mergeActive) return 'working';
        return s.mergeQueue.length > 0 && s.mainRed ? 'blocked' : 'starved';
      default:
        return 'working';
    }
  }

  queueDepth(key: StationKey): number {
    const s = this.sim;
    switch (key) {
      case 'backlog':
        return s.backlog.length;
      case 'checks':
        return s.checksQueue.length;
      case 'review':
        return s.reviewQueue.length;
      case 'human':
        return s.humanQueue.length;
      case 'merge':
        return s.mergeQueue.length;
      default:
        return 0;
    }
  }

  /** The station or item under the pointer, as lines of text, or null. */
  tooltip(): string[] | null {
    const h = this.hover;
    if (!h) return null;
    for (const sp of this.sprites.values()) {
      if (sp.gone > 0 || Math.abs(sp.x - h.x) > SQ || Math.abs(sp.y - h.y) > SQ) continue;
      const it = sp.item;
      const lines = [`#${it.id} ${it.spec.cls}, size ${it.spec.size}`, `at ${it.place}${it.active ? '' : ' (waiting)'}`];
      if (it.attempt > 0) lines.push(`rework round ${it.attempt}`);
      if (it.rebases > 0) lines.push(`rebased ${it.rebases}x`);
      if (it.place === 'blocked') lines.push(`blocked: ${it.blockedReason}`);
      if (it.urgent) lines.push(it.fixFor ? `fix for red main (#${it.fixFor})` : 'incident follow-up');
      return lines;
    }
    for (const st of STATIONS) {
      const b = st.box;
      if (h.x < b.x || h.x > b.x + b.w || h.y < b.y - 20 || h.y > b.y + b.h) continue;
      const u = this.util[st.key];
      const lines = [st.label, `light: ${this.light(st.key)}`];
      if (u && u.ticks > 0) lines.push(`utilization this shift: ${Math.round((100 * u.busy) / u.ticks)}%`);
      if (['backlog', 'checks', 'review', 'human', 'merge'].includes(st.key)) lines.push(`queue depth: ${this.queueDepth(st.key)}`);
      return lines;
    }
    return null;
  }

  // ---------- layout: where the simulator says each item is ----------

  private targets(): Map<Item, { x: number; y: number; place: string }> {
    const s = this.sim;
    const out = new Map<Item, { x: number; y: number; place: string }>();
    const grid = (items: readonly Item[], box: Box, cols: number, x0: number, y0: number, place: string, maxRows = 99) => {
      items.forEach((it, i) => {
        const r = Math.min(maxRows - 1, Math.floor(i / cols));
        out.set(it, { x: box.x + x0 + (i % cols) * PITCH, y: box.y + y0 + r * PITCH, place });
      });
    };
    const rowed = (key: 'work' | 'checks' | 'ci' | 'review', items: readonly Item[], x: number, place: string) => {
      const rows = this.rows[key].sync(items.map(i => i.id));
      for (const it of items) {
        const r = Math.min(MAX_ROWS - 1, rows.get(it.id) ?? 0);
        out.set(it, { x, y: TOP + 34 + r * ROW_H, place });
      }
    };
    grid(s.backlog, BOX.backlog, 11, 12, 34, 'backlog', 24);
    rowed('work', s.working, BOX.work.x + 16, 'work');
    grid(s.checksQueue, BOX.checks, 3, 12, 34, 'checks-q', 24);
    rowed('checks', s.checksActive, BOX.checks.x + 54, 'checks');
    rowed('ci', s.ciActive, BOX.ci.x + 14, 'ci');
    grid(s.reviewQueue, BOX.review, 2, 12, 34, 'review-q', 24);
    rowed('review', s.reviewActive, BOX.review.x + 40, 'review');
    grid(
      s.humanQueue.filter(t => t.kind === 'review').map(t => t.item),
      BOX.human,
      4,
      12,
      120,
      'human-q',
      22,
    );
    if (s.humanActive?.kind === 'review') out.set(s.humanActive.item, { x: BOX.human.x + 16, y: TOP + 64, place: 'human' });
    grid(s.mergeQueue, BOX.merge, 3, 12, 84, 'merge-q', 24);
    if (s.mergeActive) out.set(s.mergeActive, { x: BOX.merge.x + 16, y: TOP + 50, place: 'merge' });
    grid(s.blocked, BLOCKED_BOX, 13, 12, 28, 'blocked', 3);
    return out;
  }

  // ---------- drawing ----------

  /** Advance sprites by dt seconds at the given sim speed and draw one frame. */
  draw(dt: number, speed: number): void {
    const ctx = this.ctx;
    const s = this.sim;
    if (s.mainRed && !this.lastRed) this.flash = 0.5;
    this.lastRed = s.mainRed;
    this.flash = Math.max(0, this.flash - dt);

    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, W, H);
    this.drawGrid();
    this.drawRail();
    for (const st of STATIONS) this.drawStation(st.key, st.label, st.box);
    this.drawWires();
    this.drawBlockedBin();
    this.drawDetails();
    this.moveSprites(dt, speed);
    this.drawSprites();
    this.drawTooltip();
  }

  private drawGrid(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(0,240,255,0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 24) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = 0; y <= H; y += 24) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();
  }

  private drawRail(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(255,51,85,0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(BOX.merge.x + BOX.merge.w / 2, TOP);
    ctx.lineTo(BOX.merge.x + BOX.merge.w / 2, RAIL_Y);
    ctx.lineTo(BOX.work.x + BOX.work.w / 2, RAIL_Y);
    ctx.lineTo(BOX.work.x + BOX.work.w / 2, TOP);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `11px ${CAPS}`;
    ctx.textAlign = 'left';
    ctx.fillText('REWORK AND REBASE', BOX.work.x + BOX.work.w / 2 + 8, RAIL_Y - 6);
  }

  private drawStation(key: StationKey, label: string, b: Box): void {
    const ctx = this.ctx;
    const light = this.light(key);
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = key === 'main' ? (this.sim.mainRed ? COLORS.red : 'rgba(0,255,156,0.45)') : 'rgba(0,240,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    ctx.fillStyle = COLORS.text;
    ctx.font = `12px ${CAPS}`;
    ctx.textAlign = 'left';
    ctx.fillText(label, b.x + 8, b.y + 18);
    if (key !== 'intake' && key !== 'main') {
      ctx.fillStyle = { working: COLORS.green, starved: '#3a3f4f', blocked: COLORS.red, paused: COLORS.amber }[light];
      ctx.beginPath();
      ctx.arc(b.x + b.w - 10, b.y + 14, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawWires(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(0,240,255,0.35)';
    ctx.fillStyle = 'rgba(0,240,255,0.35)';
    const y = BOTTOM - 16;
    for (let i = 0; i < STATIONS.length - 1; i++) {
      const a = STATIONS[i]!.box;
      const b = STATIONS[i + 1]!.box;
      const x0 = a.x + a.w;
      const x1 = b.x;
      ctx.beginPath();
      ctx.moveTo(x0, y + 0.5);
      ctx.lineTo(x1 - 4, y + 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x1, y + 0.5);
      ctx.lineTo(x1 - 5, y - 3);
      ctx.lineTo(x1 - 5, y + 4);
      ctx.fill();
    }
  }

  private drawBlockedBin(): void {
    const ctx = this.ctx;
    const b = BLOCKED_BOX;
    ctx.strokeStyle = this.sim.blocked.length ? 'rgba(255,51,85,0.6)' : 'rgba(255,51,85,0.2)';
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `11px ${CAPS}`;
    ctx.textAlign = 'left';
    ctx.fillText(`BLOCKED · ${this.sim.blocked.length} · NEEDS A HUMAN`, b.x + 8, b.y + 16);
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

  private drawDetails(): void {
    const s = this.sim;
    const c = s.config;

    // intake: today's demand
    if (s.shift !== this.shiftSeen) {
      this.shiftSeen = s.shift;
      this.arrivedBase = s.totals.demandedArrived;
    }
    this.text(`${s.totals.demandedArrived - this.arrivedBase}`, BOX.intake.x + 8, TOP + 44, COLORS.ink, `600 16px ${MONO}`);
    this.text('in today', BOX.intake.x + 8, TOP + 60);

    // backlog
    this.text(`${s.backlog.length} waiting`, BOX.backlog.x + 8, BOTTOM - 26);
    this.text(`WIP ${s.inFlight}/${c.wip}`, BOX.backlog.x + 8, BOTTOM - 40, s.inFlight >= c.wip ? COLORS.amber : COLORS.muted);
    if (s.backlog.length > 264) this.text(`+${s.backlog.length - 264}`, BOX.backlog.x + BOX.backlog.w - 8, BOTTOM - 26, COLORS.text, `11px ${MONO}`, 'right');

    // worker rows
    const paused = s.workerPaused();
    const rows = this.rows.work.sync(s.working.map(i => i.id));
    for (const it of s.working) {
      const r = Math.min(MAX_ROWS - 1, rows.get(it.id) ?? 0);
      const y = TOP + 34 + r * ROW_H;
      this.bar(BOX.work.x + 30, y + 6, 76, 1 - it.left / it.total, paused ? COLORS.amber : COLORS.accent);
      this.text(paused ? 'paused' : it.workTask, BOX.work.x + 110, y + 10, paused ? COLORS.amber : COLORS.muted);
    }
    this.text(`${c.tier} model`, BOX.work.x + 8, BOTTOM - 26);

    // checks: environments
    const envs = typeof c.envs === 'number' ? c.envs : c.wip;
    const crows = this.rows.checks.sync(s.checksActive.map(i => i.id));
    for (let e = 0; e < Math.min(envs, MAX_ROWS); e++) {
      const y = TOP + 34 + e * ROW_H;
      this.ctx.strokeStyle = 'rgba(255,230,0,0.5)';
      this.ctx.strokeRect(BOX.checks.x + 46.5, y - 8.5, 66, 24);
    }
    for (const it of s.checksActive) {
      const r = Math.min(MAX_ROWS - 1, crows.get(it.id) ?? 0);
      this.bar(BOX.checks.x + 66, TOP + 34 + r * ROW_H + 2, 42, 1 - it.left / it.total, COLORS.env);
    }
    this.text(`${envs} env${envs === 1 ? '' : 's'}`, BOX.checks.x + 8, BOTTOM - 26, COLORS.env);
    this.text(`${s.checksQueue.length} queued`, BOX.checks.x + 8, BOTTOM - 40);

    // ci
    const cirows = this.rows.ci.sync(s.ciActive.map(i => i.id));
    for (const it of s.ciActive) {
      const r = Math.min(MAX_ROWS - 1, cirows.get(it.id) ?? 0);
      this.bar(BOX.ci.x + 28, TOP + 34 + r * ROW_H + 2, 64, 1 - it.left / it.total, COLORS.green);
    }
    this.text(`${s.ciActive.length} running`, BOX.ci.x + 8, BOTTOM - 26);

    // review agent
    const rrows = this.rows.review.sync(s.reviewActive.map(i => i.id));
    for (const it of s.reviewActive) {
      const r = Math.min(MAX_ROWS - 1, rrows.get(it.id) ?? 0);
      this.bar(BOX.review.x + 54, TOP + 34 + r * ROW_H + 2, 48, 1 - it.left / it.total, COLORS.accent);
    }
    this.text(c.review === 'off' ? 'off' : c.review, BOX.review.x + 8, BOTTOM - 26);

    // human
    const hb = BOX.human;
    if (c.human === 'off') this.text('OFF: changes skip', hb.x + 8, TOP + 40, COLORS.amber);
    const humanReviews = s.humanQueue.filter(t => t.kind === 'review').length;
    this.text(`${humanReviews} waiting`, hb.x + 8, TOP + 112);
    if (s.humanActive) {
      const task = s.humanActive;
      const label = task.kind === 'review' ? 'reviewing' : task.kind === 'unblock' ? 'unblocking' : 'INCIDENT';
      this.text(label, hb.x + 30, TOP + 68, task.kind === 'incident' ? COLORS.red : COLORS.text);
      if (task.kind === 'review') this.bar(hb.x + 30, TOP + 74, 80, 1 - s.humanLeft / task.item.total, COLORS.accent);
    }
    const cap = s.current.attentionCap;
    this.text('attention', hb.x + 8, BOTTOM - 40);
    this.bar(hb.x + 8, BOTTOM - 34, hb.w - 16, cap > 0 ? s.attention / cap : 0, s.attention <= 0 ? COLORS.red : COLORS.amber);
    this.text(`${Math.max(0, s.attention).toFixed(1)} of ${cap.toFixed(0)} left`, hb.x + 8, BOTTOM - 20, s.attention <= 0 ? COLORS.red : COLORS.muted);

    // merge
    if (s.mainRed) this.text('HELD', BOX.merge.x + 8, TOP + 40, COLORS.red, `12px ${CAPS}`);
    this.text(`${s.mergeQueue.length} queued`, BOX.merge.x + 8, BOTTOM - 26);

    // main
    const mb = BOX.main;
    const cx = mb.x + mb.w / 2;
    const trunk = s.mainRed ? COLORS.red : COLORS.green;
    this.ctx.fillStyle = s.mainRed ? 'rgba(255,51,85,0.14)' : 'rgba(0,255,156,0.10)';
    this.ctx.fillRect(cx - 9, TOP + 28, 18, BOTTOM - TOP - 76);
    this.ctx.fillStyle = trunk;
    this.ctx.fillRect(cx - 1, TOP + 28, 2, BOTTOM - TOP - 76);
    if (this.flash > 0) {
      this.ctx.strokeStyle = COLORS.red;
      this.ctx.globalAlpha = this.flash * 2;
      this.ctx.strokeRect(mb.x - 3.5, mb.y - 3.5, mb.w + 7, mb.h + 7);
      this.ctx.globalAlpha = 1;
    }
    this.text(s.mainRed ? 'RED' : 'GREEN', cx, BOTTOM - 30, trunk, `600 13px ${MONO}`, 'center');
    this.text(`${s.totals.merged} merged`, cx, BOTTOM - 14, COLORS.muted, `11px ${MONO}`, 'center');
  }

  private moveSprites(dt: number, speed: number): void {
    const targets = this.targets();
    const v = 260 + 70 * speed;
    const live = new Set<number>();
    for (const [item, t] of targets) {
      live.add(item.id);
      let sp = this.sprites.get(item.id);
      if (!sp) {
        sp = { x: BOX.intake.x + 30, y: TOP + 74, place: 'intake', via: [], alpha: 0, item, gone: 0 };
        this.sprites.set(item.id, sp);
      }
      if (sp.place !== t.place) {
        // Back to a worker from anywhere downstream: up to the rail, along it, then down.
        if (t.place === 'work' && sp.place !== 'backlog' && sp.place !== 'intake' && sp.place !== 'work') {
          sp.via = [
            { x: sp.x, y: RAIL_Y },
            { x: t.x, y: RAIL_Y },
          ];
        } else sp.via = [];
        sp.place = t.place;
      }
      sp.alpha = Math.min(1, sp.alpha + dt * 4);
      step(sp, sp.via[0] ?? t, v * dt, () => sp.via.shift());
    }
    for (const [id, sp] of this.sprites) {
      if (live.has(id)) continue;
      sp.gone += dt;
      if (sp.item.place === 'merged') {
        // Into main, then down the trunk and out.
        const cx = BOX.main.x + BOX.main.w / 2 - SQ / 2;
        step(sp, { x: cx, y: BOTTOM - 48 }, v * dt * 0.8, () => undefined);
        sp.alpha = Math.max(0, 1 - Math.max(0, sp.gone - 0.6) * 2);
      } else {
        sp.alpha = Math.max(0, 1 - sp.gone * 2);
      }
      if (sp.alpha <= 0) this.sprites.delete(id);
    }
  }

  private drawSprites(): void {
    const ctx = this.ctx;
    for (const sp of this.sprites.values()) {
      const it = sp.item;
      const color = CLASS_COLORS[it.spec.cls];
      ctx.globalAlpha = sp.alpha;
      const moving = sp.via.length > 0;
      if (moving) {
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
        ctx.fillStyle = it.place === 'blocked' ? COLORS.red : color;
        ctx.fillRect(sp.x, sp.y, SQ, SQ);
      }
      if (it.attempt > 0 && it.place !== 'merged') {
        ctx.fillStyle = COLORS.red;
        ctx.fillRect(sp.x + SQ - 2, sp.y - 2, 3, 3);
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawTooltip(): void {
    const lines = this.tooltip();
    const h = this.hover;
    if (!lines || !h) return;
    const ctx = this.ctx;
    ctx.font = `11px ${MONO}`;
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 16;
    const hh = lines.length * 15 + 10;
    const x = Math.min(W - w - 4, h.x + 14);
    const y = Math.min(H - hh - 4, h.y + 14);
    ctx.fillStyle = 'rgba(5,5,8,0.94)';
    ctx.fillRect(x, y, w, hh);
    ctx.strokeStyle = COLORS.accent;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, hh - 1);
    lines.forEach((l, i) => this.text(l, x + 8, y + 18 + i * 15, i === 0 ? COLORS.ink : COLORS.text));
  }
}

function step(sp: Sprite, to: { x: number; y: number }, maxDist: number, arrived: () => void): void {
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
