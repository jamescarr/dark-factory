/**
 * The one routine that draws a part body. It reads the part's row (role and name) and nothing
 * else, so a part added to the catalog is drawn with no change here.
 */
import type { PartRow } from '../engine/part';
import { PART } from './geometry';

export interface Theme {
  fill: string;
  border: string;
  focus: string;
  bright: string;
  muted: string;
  mono: string;
}

/** The colors and the type face of the page, read from its CSS custom properties. */
export function readTheme(el: Element): Theme {
  const css = getComputedStyle(el);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    fill: get('--panel-raised'),
    border: get('--border'),
    focus: get('--cyan'),
    bright: get('--bright'),
    muted: get('--muted'),
    mono: get('--mono'),
  };
}

const PAD = 12;

/** Cuts `text` with an ellipsis until it fits `width`. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut)}…`).width > width) cut--;
  return `${text.slice(0, cut)}…`;
}

/** Draws a body with its top-left corner at (x, y); `k` is the view's scale, so lines stay one screen pixel. A selected body has a thick border and an outline around it. */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, row: PartRow, selected: boolean, theme: Theme, k: number): void {
  ctx.fillStyle = theme.fill;
  ctx.fillRect(x, y, PART.w, PART.h);
  ctx.strokeStyle = selected ? theme.focus : theme.border;
  ctx.lineWidth = (selected ? 2 : 1) / k;
  ctx.strokeRect(x, y, PART.w, PART.h);
  if (selected) {
    const gap = 4;
    ctx.lineWidth = 1 / k;
    ctx.strokeRect(x - gap, y - gap, PART.w + 2 * gap, PART.h + 2 * gap);
  }
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.muted;
  ctx.font = `11px ${theme.mono}`;
  ctx.fillText(row.role, x + PAD, y + 24);
  ctx.fillStyle = theme.bright;
  ctx.font = `14px ${theme.mono}`;
  ctx.fillText(fit(ctx, row.kind, PART.w - 2 * PAD), x + PAD, y + 48);
}
