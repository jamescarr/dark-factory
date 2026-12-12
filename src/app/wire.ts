/**
 * Draws a wire along the corners `route` gives, with square bends and an arrowhead where it enters its
 * input. A work wire is one thin line in the muted text color, and amber while the queue it feeds is full;
 * items ride it as their own marks. A signal wire is one thinner dashed line that carries its number on a
 * plate at its midpoint (`drawSignalValue`), so the two kinds differ without color. The selected wire is drawn over the rest,
 * wider and in the focus color, with a square ring round each of its ends (`drawWireEnds`), so the player sees which wire
 * Delete takes away.
 */
import type { Carries } from '../engine/item';
import type { Theme } from './body';
import { TEXT, type Point } from './geometry';

const SIGNAL_DASH = [6, 4];
const SIGNAL_WIDTH = 1;
const WORK_WIDTH = 1.5;
/** A selected wire is drawn this much wider, in screen pixels. */
const SELECTED_WIDER = 2;
/** The ring round each end of the selected wire: how far across, in world pixels, and how wide its line, in screen pixels. */
const END_MARK = { size: 12, width: 1.5 } as const;
const SIGNAL_ALPHA = 0.6;
/** The arrowhead at an input: how far back it reaches, and how far it spreads either side. */
const HEAD = { len: 8, half: 4 } as const;

/** The path without a corner that repeats the one before it. */
function clean(path: readonly Point[]): Point[] {
  return path.filter((p, i) => i === 0 || p.x !== path[i - 1]!.x || p.y !== path[i - 1]!.y);
}

/**
 * Draws one wire; `k` is the view's scale, so its width stays in screen pixels. A selected wire is cyan and
 * wider; the board draws it last, so it lies over the rest. `full` says the queue a work wire feeds holds all it can, which turns it amber.
 */
export function drawWire(ctx: CanvasRenderingContext2D, path: readonly Point[], carries: Carries, selected: boolean, full: boolean, theme: Theme, k: number): void {
  const points = clean(path);
  const first = points[0];
  const last = points.at(-1);
  const before = points.at(-2);
  if (!first || !last || !before) return;
  const signal = carries === 'signal';
  const run = Math.hypot(last.x - before.x, last.y - before.y);
  const ux = (last.x - before.x) / run;
  const uy = (last.y - before.y) / run;
  const color = selected || signal ? theme.focus : full ? theme.amber : theme.muted;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.globalAlpha = signal && !selected ? SIGNAL_ALPHA : 1;
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  ctx.lineWidth = ((signal ? SIGNAL_WIDTH : WORK_WIDTH) + (selected ? SELECTED_WIDER : 0)) / k;
  if (signal) ctx.setLineDash(SIGNAL_DASH.map(d => d / k));
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Every wire enters its input from the left.
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(last.x - ux * HEAD.len - uy * HEAD.half, last.y - uy * HEAD.len + ux * HEAD.half);
  ctx.lineTo(last.x - ux * HEAD.len + uy * HEAD.half, last.y - uy * HEAD.len - ux * HEAD.half);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** The mark of the selected wire: a square ring in the focus color round its output and its input, drawn over the ports there. */
export function drawWireEnds(ctx: CanvasRenderingContext2D, path: readonly Point[], theme: Theme, k: number): void {
  const first = path[0];
  const last = path.at(-1);
  if (!first || !last) return;
  ctx.strokeStyle = theme.focus;
  ctx.lineWidth = END_MARK.width / k;
  const half = END_MARK.size / 2;
  for (const end of [first, last]) ctx.strokeRect(end.x - half, end.y - half, END_MARK.size, END_MARK.size);
}

/** The number a signal wire carries, on a small plate at `at` (its midpoint), so it reads over the dashes. */
export function drawSignalValue(ctx: CanvasRenderingContext2D, at: Point, shown: string, theme: Theme, k: number): void {
  ctx.font = `${TEXT.world}px ${theme.mono}`;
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
