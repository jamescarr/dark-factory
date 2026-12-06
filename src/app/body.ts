/**
 * The one routine that draws a part body. It reads the part's row (role and name) and the tank
 * reading of the part, and nothing else, so a part added to the catalog is drawn with no change here.
 */
import type { PartRow } from '../engine/part';
import type { TankReading } from '../engine/readings';
import { GAUGE, drawGauge } from './gauge';
import { PART, portPoints, type Point } from './geometry';
import { drawIcon } from './icon-draw';
import { iconFor } from './icons';
import { share } from './tank';

export interface Theme {
  fill: string;
  border: string;
  focus: string;
  text: string;
  bright: string;
  muted: string;
  magenta: string;
  yellow: string;
  amber: string;
  red: string;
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
    text: get('--text'),
    bright: get('--bright'),
    muted: get('--muted'),
    magenta: get('--magenta'),
    yellow: get('--yellow'),
    amber: get('--amber'),
    red: get('--red'),
    mono: get('--mono'),
  };
}

const PAD = 12;
/** The icon at the left of a body, in pixels across, and where the text starts to its right. */
const ICON = { size: 24, top: 20 } as const;
const TEXT_X = PAD + ICON.size + 8;

/** Cuts `text` with an ellipsis until it fits `width`. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut)}…`).width > width) cut--;
  return `${text.slice(0, cut)}…`;
}

/**
 * Draws a body with its top-left corner at (x, y); `k` is the view's scale, so lines stay one screen pixel.
 * A selected body has a thick border and an outline around it. A part that holds a tank shows its gauge
 * at the right of the bottom strip, where its work sits. A part not placed yet has no number: pass null. Its icon is at the left and its text starts to the right of it.
 */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, id: number | null, row: PartRow, selected: boolean, tank: TankReading | null, theme: Theme, k: number): void {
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
  drawIcon(ctx, iconFor(row), x + PAD, y + ICON.top, ICON.size, theme.text);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.muted;
  ctx.font = `11px ${theme.mono}`;
  ctx.fillText(row.role, x + TEXT_X, y + 24);
  ctx.fillStyle = theme.bright;
  ctx.font = `13px ${theme.mono}`;
  ctx.fillText(fit(ctx, row.kind, PART.w - TEXT_X - PAD), x + TEXT_X, y + 48);
  ctx.fillStyle = theme.muted;
  ctx.font = `11px ${theme.mono}`;
  ctx.textAlign = 'right';
  if (id !== null) ctx.fillText(`#${id}`, x + PART.w - PAD, y + 24);
  ctx.textAlign = 'left';
  if (!tank) return;
  const { w, h } = GAUGE.part;
  const gaugeX = x + PART.w - PAD - w;
  const gaugeY = y + PART.h - 15;
  drawGauge(ctx, gaugeX, gaugeY, w, h, share(tank.level, tank.size), theme, k);
  ctx.fillStyle = theme.muted;
  ctx.font = `10px ${theme.mono}`;
  ctx.textAlign = 'right';
  ctx.fillText('tank', gaugeX - 6, gaugeY + h + 1);
  ctx.textAlign = 'left';
}

/** How a port looks: at rest, reachable by the wire being drawn, or the one that wire would join. */
export type PortState = 'idle' | 'open' | 'aim';

/** Port marks are this many world pixels across. A work port is a square and a signal port a circle. */
const MARK = 8;
const LABEL_GAP = 6;

/**
 * Draws a part's ports where `portPoints` puts them. `state` says how each looks, by port name;
 * `labels` writes the names outside the body, inputs to its left and outputs to its right.
 */
export function drawPorts(
  ctx: CanvasRenderingContext2D,
  at: Point,
  row: PartRow,
  state: ReadonlyMap<string, PortState>,
  labels: boolean,
  theme: Theme,
  k: number,
): void {
  ctx.lineWidth = 1 / k;
  ctx.font = `10px ${theme.mono}`;
  for (const port of portPoints(at, row.ports)) {
    const mode = state.get(port.name) ?? 'idle';
    ctx.beginPath();
    if (port.carries === 'signal') ctx.arc(port.x, port.y, MARK / 2, 0, Math.PI * 2);
    else ctx.rect(port.x - MARK / 2, port.y - MARK / 2, MARK, MARK);
    ctx.fillStyle = mode === 'aim' ? theme.focus : theme.fill;
    ctx.fill();
    ctx.strokeStyle = mode === 'idle' ? theme.muted : theme.focus;
    ctx.stroke();
    if (!labels) continue;
    ctx.fillStyle = mode === 'idle' ? theme.muted : theme.bright;
    ctx.textAlign = port.dir === 'out' ? 'left' : 'right';
    ctx.fillText(port.name, port.x + (port.dir === 'out' ? LABEL_GAP : -LABEL_GAP), port.y - 4);
  }
  ctx.textAlign = 'left';
}
