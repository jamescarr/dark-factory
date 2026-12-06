/**
 * Draws a wire along the corners `route` gives, with square bends. A work wire is a belt: two
 * parallel rails with chevrons that point at the input and slide toward it, and an arrowhead where it
 * enters. A belt into a full queue stands still and shows two amber bars before its arrowhead. A signal wire is one thin dashed
 * line that carries its number on a plate at its midpoint (`drawSignalValue`), so the two kinds differ without color. Where the chevrons are comes from the caller.
 */
import type { Carries } from '../engine/item';
import { BELT, chevrons, clean, offsetPath, type Flow } from './belt';
import type { Theme } from './body';
import type { Point } from './geometry';

const SIGNAL_DASH = [6, 4];
const SIGNAL_WIDTH = 1;
const RAIL_WIDTH = 1.5;
const REST_ALPHA = 0.6;
/** The arrowhead at an input: how far back it reaches, and how far it spreads either side. */
const HEAD = { signal: { len: 8, half: 4 }, belt: { len: 10, half: BELT.half } } as const;
/** A chevron reaches this far ahead of its centre and behind it, and its wings spread this far either side. */
const CHEVRON = { reach: 3, wing: 4, width: 1.5 } as const;
/** The bars of a stopped belt: their distances back from the input, and how thick they are. */
const STOP = { at: [14, 20], width: 3 } as const;

const STILL: Flow = { phase: 0, stopped: false };

function trace(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  const [first, ...rest] = points;
  if (!first) return;
  ctx.moveTo(first.x, first.y);
  for (const p of rest) ctx.lineTo(p.x, p.y);
}

export function drawWire(ctx: CanvasRenderingContext2D, path: readonly Point[], carries: Carries, selected: boolean, theme: Theme, k: number, flow: Flow = STILL): void {
  const points = clean(path);
  const first = points[0];
  const last = points.at(-1);
  const before = points.at(-2);
  if (!first || !last || !before) return;
  const signal = carries === 'signal';
  const head = signal ? HEAD.signal : HEAD.belt;
  const run = Math.hypot(last.x - before.x, last.y - before.y);
  const ux = (last.x - before.x) / run;
  const uy = (last.y - before.y) / run;
  ctx.strokeStyle = theme.focus;
  ctx.fillStyle = theme.focus;
  ctx.globalAlpha = selected ? 1 : REST_ALPHA;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  if (signal) {
    ctx.lineWidth = (SIGNAL_WIDTH + (selected ? 1 : 0)) / k;
    ctx.setLineDash(SIGNAL_DASH.map(d => d / k));
    ctx.beginPath();
    trace(ctx, points);
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.lineWidth = (RAIL_WIDTH + (selected ? 1 : 0)) / k;
    ctx.beginPath();
    trace(ctx, offsetPath(points, BELT.half));
    trace(ctx, offsetPath(points, -BELT.half));
    ctx.stroke();
    const stopAt = Math.max(...STOP.at) + STOP.width / 2;
    ctx.strokeStyle = flow.stopped ? theme.muted : theme.focus;
    ctx.lineWidth = CHEVRON.width / k;
    ctx.beginPath();
    for (const c of chevrons(points, flow.phase, head.len + BELT.arm + (flow.stopped ? stopAt : 0))) {
      const nx = -c.dy * CHEVRON.wing;
      const ny = c.dx * CHEVRON.wing;
      const tx = c.x - c.dx * CHEVRON.reach;
      const ty = c.y - c.dy * CHEVRON.reach;
      ctx.moveTo(tx + nx, ty + ny);
      ctx.lineTo(c.x + c.dx * CHEVRON.reach, c.y + c.dy * CHEVRON.reach);
      ctx.lineTo(tx - nx, ty - ny);
    }
    ctx.stroke();
    if (flow.stopped) {
      ctx.globalAlpha = 1;
      ctx.strokeStyle = theme.amber;
      ctx.lineWidth = STOP.width / k;
      ctx.beginPath();
      for (const back of STOP.at) {
        const cx = last.x - ux * back;
        const cy = last.y - uy * back;
        ctx.moveTo(cx - uy * BELT.half, cy + ux * BELT.half);
        ctx.lineTo(cx + uy * BELT.half, cy - ux * BELT.half);
      }
      ctx.stroke();
      ctx.globalAlpha = selected ? 1 : REST_ALPHA;
    }
  }
  // Every wire enters its input from the left.
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(last.x - ux * head.len - uy * head.half, last.y - uy * head.len + ux * head.half);
  ctx.lineTo(last.x - ux * head.len + uy * head.half, last.y - uy * head.len - ux * head.half);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The number a signal wire carries, on a small plate at `at` (its midpoint), so it reads over the dashes. */
export function drawSignalValue(ctx: CanvasRenderingContext2D, at: Point, shown: string, theme: Theme, k: number): void {
  ctx.font = `10px ${theme.mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const width = ctx.measureText(shown).width;
  ctx.fillStyle = theme.fill;
  ctx.fillRect(at.x - width / 2 - 4, at.y - 8, width + 8, 16);
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1 / k;
  ctx.strokeRect(at.x - width / 2 - 4, at.y - 8, width + 8, 16);
  ctx.fillStyle = theme.bright;
  ctx.fillText(shown, at.x, at.y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
