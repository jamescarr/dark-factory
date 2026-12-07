/**
 * Tank gauges and the mark of an item that gave up. A gauge is a track with a bar of how full the
 * tank is; an empty tank is a hollow amber outline with no bar, so it reads without color. A gave-up
 * item has a red cross over it. Lines stay one screen pixel at any zoom.
 */
import type { Theme } from './body';
import type { ContextReading } from '../engine/readings';
import { ITEM } from './items';
import { CONTEXT, contextShare } from './stocks';

/**
 * Placeholders until the balance bullet, in world pixels: the gauge on a part's body, the smaller one under an item,
 * and the one for a worker's context (its bar spans `CONTEXT.span` ceilings).
 */
export const GAUGE = { part: { w: 56, h: 5 }, item: { w: 9, h: 2, drop: 7 }, context: { w: 36, h: 5 } } as const;

/** A gauge with its top-left corner at (x, y), `fill` of it from 0 to 1 full. */
export function drawGauge(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: number, theme: Theme, k: number): void {
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = theme.muted;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  if (fill > 0) {
    ctx.fillStyle = theme.bright;
    ctx.fillRect(x, y, w * fill, h);
    return;
  }
  ctx.strokeStyle = theme.amber;
  ctx.lineWidth = 1 / k;
  ctx.strokeRect(x, y, w, h);
}

/**
 * A worker's context gauge with its top-left corner at (x, y): the bar up to the ceiling's tick in the bright
 * color, what lies past the tick in red. The tick is a line across the bar, so a full bar and one past the
 * ceiling differ by shape and not by color alone.
 */
export function drawContextGauge(ctx: CanvasRenderingContext2D, x: number, y: number, reading: ContextReading, theme: Theme, k: number): void {
  const { w, h } = GAUGE.context;
  const tick = w / CONTEXT.span;
  const reach = w * contextShare(reading);
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = theme.muted;
  ctx.fillRect(x, y, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = theme.bright;
  ctx.fillRect(x, y, Math.min(reach, tick), h);
  if (reach > tick) {
    ctx.fillStyle = theme.red;
    ctx.fillRect(x + tick, y, reach - tick, h);
  }
  ctx.fillStyle = theme.text;
  ctx.fillRect(x + tick - 0.5 / k, y - 2, 1 / k, h + 4);
}

/** The gauge under an item centred on (x, y). */
export function drawItemGauge(ctx: CanvasRenderingContext2D, x: number, y: number, fill: number, theme: Theme, k: number): void {
  const { w, h, drop } = GAUGE.item;
  drawGauge(ctx, x - w / 2, y + drop, w, h, fill, theme, k);
}

/** A red cross over the item centred on (x, y): it gave up. */
export function drawStrike(ctx: CanvasRenderingContext2D, x: number, y: number, theme: Theme, k: number): void {
  const r = ITEM.size / 2 + 2;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
  ctx.lineWidth = 1.5 / k;
  ctx.strokeStyle = theme.red;
  ctx.stroke();
}
