/**
 * Tank gauges and the mark of an item that gave up. A gauge is a track with a bar of how full the
 * tank is; an empty tank is a hollow amber outline with no bar, so it reads without color. A gave-up
 * item has a red cross over it. Lines stay one screen pixel at any zoom.
 */
import type { Theme } from './body';
import { ITEM } from './items';

/** Placeholders until the balance bullet, in world pixels: the gauge on a part's body, and the smaller one under an item. */
export const GAUGE = { part: { w: 56, h: 5 }, item: { w: 9, h: 2, drop: 7 } } as const;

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
