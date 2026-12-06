/**
 * The light on a machine tile and the color of its state word. Each state has its own shape as well
 * as its color, so a state reads in grayscale: a hollow square is idle, a solid square working, a
 * triangle waiting or full, two bars held, a cross failed. The word beside it says the rest.
 */
import type { PartState } from '../engine/readings';
import type { Theme } from './body';

/** A light is this many world pixels across. */
export const LIGHT = 10;

/** What color a state's light and word are drawn in. */
export function stateColor(state: PartState, theme: Theme): string {
  switch (state) {
    case 'working':
      return theme.green;
    case 'waiting':
    case 'full':
    case 'held':
      return theme.amber;
    case 'failed':
      return theme.red;
    case 'idle':
      return theme.muted;
  }
}

/** Draws the light of `state` centred on (cx, cy); lines stay one and a half screen pixels at any zoom `k`. */
export function drawLight(ctx: CanvasRenderingContext2D, cx: number, cy: number, state: PartState, theme: Theme, k: number): void {
  const r = LIGHT / 2;
  const color = stateColor(state, theme);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 / k;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  switch (state) {
    case 'idle':
      ctx.strokeRect(cx - r + 0.75 / k, cy - r + 0.75 / k, LIGHT - 1.5 / k, LIGHT - 1.5 / k);
      return;
    case 'working':
      ctx.fillRect(cx - r, cy - r, LIGHT, LIGHT);
      return;
    case 'waiting':
    case 'full':
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.lineTo(cx - r, cy + r);
      ctx.closePath();
      ctx.fill();
      return;
    case 'held':
      ctx.fillRect(cx - r, cy - r, 3, LIGHT);
      ctx.fillRect(cx + r - 3, cy - r, 3, LIGHT);
      return;
    case 'failed':
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
      return;
  }
}
