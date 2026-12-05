/** Draws a wire along the corners `route` gives. A work wire is a solid line and a signal wire a dashed one, so they differ without color. */
import type { Carries } from '../engine/item';
import type { Theme } from './body';
import { WIRE, type Point } from './geometry';

const ARROW = 8;
const WORK_WIDTH = 2;
const SIGNAL_WIDTH = 1;
const SIGNAL_DASH = [6, 4];
const REST_ALPHA = 0.6;

export function drawWire(ctx: CanvasRenderingContext2D, path: readonly Point[], carries: Carries, selected: boolean, theme: Theme, k: number): void {
  const first = path[0];
  const last = path.at(-1);
  if (!first || !last || path.length < 2) return;
  const signal = carries === 'signal';
  ctx.strokeStyle = theme.focus;
  ctx.fillStyle = theme.focus;
  ctx.globalAlpha = selected ? 1 : REST_ALPHA;
  ctx.lineWidth = ((signal ? SIGNAL_WIDTH : WORK_WIDTH) + (selected ? 1 : 0)) / k;
  ctx.setLineDash(signal ? SIGNAL_DASH.map(d => d / k) : []);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < path.length - 1; i++) {
    const before = path[i - 1]!;
    const here = path[i]!;
    const after = path[i + 1]!;
    const r = Math.min(WIRE.corner, Math.hypot(here.x - before.x, here.y - before.y) / 2, Math.hypot(after.x - here.x, after.y - here.y) / 2);
    ctx.arcTo(here.x, here.y, after.x, after.y, r);
  }
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.setLineDash([]);
  // Every wire enters its input from the left.
  ctx.beginPath();
  ctx.moveTo(last.x, last.y);
  ctx.lineTo(last.x - ARROW, last.y - ARROW / 2);
  ctx.lineTo(last.x - ARROW, last.y + ARROW / 2);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}
