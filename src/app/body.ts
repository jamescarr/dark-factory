/**
 * The one routine that draws a part body. It reads the part's row (role and name), the tank
 * reading and the state reading of the part, and nothing else, so a part added to the catalog is drawn with no change here.
 */
import type { PartRow } from '../engine/part';
import type { ContextReading, StateReading, TankReading } from '../engine/readings';
import { GAUGE, drawContextGauge, drawGauge } from './gauge';
import { KIND, PART, PORT_NAME, TEXT, kindSize, nameSpots, portPoints, type Point, type Span } from './geometry';
import { drawIcon } from './icon-draw';
import { iconFor } from './icons';
import { LIGHT, drawLight, stateColor } from './light';
import { STRIPE, drawStripe } from './stripe';
import { contextPast } from './stocks';
import { share } from './tank';

export interface Theme {
  fill: string;
  /** The board under the tiles: the plate a name or a count is written on. */
  ground: string;
  border: string;
  focus: string;
  text: string;
  bright: string;
  muted: string;
  magenta: string;
  yellow: string;
  amber: string;
  red: string;
  green: string;
  mono: string;
}

/** The colors and the type face of the page, read from its CSS custom properties. */
export function readTheme(el: Element): Theme {
  const css = getComputedStyle(el);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    fill: get('--panel-raised'),
    ground: get('--panel'),
    border: get('--border'),
    focus: get('--cyan'),
    text: get('--text'),
    bright: get('--bright'),
    muted: get('--muted'),
    magenta: get('--magenta'),
    yellow: get('--yellow'),
    amber: get('--amber'),
    red: get('--red'),
    green: get('--green'),
    mono: get('--mono'),
  };
}

/** Room past the right edge of the text, and where the text starts: past the role's stripe and the icon (see `KIND`). */
const PAD = KIND.pad;
/** The icon at the left of a body, past the role's stripe, in pixels across. */
const ICON = { size: 24, left: STRIPE.w + 8, top: 24 } as const;
const TEXT_X = KIND.left;
/** The meter along the bottom edge, in pixels tall. */
const METER = { h: 3 } as const;

/** Cuts `text` with an ellipsis until it fits `width`. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  let cut = text.length;
  while (cut > 1 && ctx.measureText(`${text.slice(0, cut)}…`).width > width) cut--;
  return `${text.slice(0, cut)}…`;
}

/**
 * What a tile shows beyond its state: how full a worker's context is, or null; whether a conflict was
 * just caught here; the access of the connectors wired to a worker's `tools` input, as one word
 * (`write`, `comment+chat`), empty when none is; and how many of its items wait on answers, as the
 * words `2 asked`, empty when none do.
 */
export interface Marks {
  readonly context: ContextReading | null;
  readonly conflict: boolean;
  readonly access: string;
  readonly asking: string;
}

/** A tile with nothing beyond its state to show. */
export const NO_MARKS: Marks = { context: null, conflict: false, access: '', asking: '' };

/** The word a tile says while a conflict flashes on it. */
export const CONFLICT_WORD = 'conflict';

/**
 * Draws a machine tile with its top-left corner at (x, y); `k` is the view's scale, so lines stay one screen pixel.
 * Left edge: the role's stripe. Then the icon, the kind and, under it, one word of state. Top right: the part's
 * number and the light of its state. Bottom edge: a meter that fills as the item furthest along nears done.
 * A selected body has a thick border and an outline around it. A part that holds a tank shows its gauge
 * at the right of the bottom strip, where its work sits. A part not placed yet has no number and no state: pass null.
 * `marks` are the stocks on the tile: a worker's context against its ceiling, and a conflict a gate caught a moment ago.
 * `note` is one short line under the state word, for what holds the part, which output a router has open or
 * where a controller's input stands against its level; it stops short of the gauge.
 */
export function drawBody(ctx: CanvasRenderingContext2D, x: number, y: number, id: number | null, row: PartRow, selected: boolean, tank: TankReading | null, state: StateReading | null, note: string | null, marks: Marks, theme: Theme, k: number): void {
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
  drawStripe(ctx, row.role, x, y, PART.h, theme.muted, 1.25);
  drawIcon(ctx, iconFor(row), x + ICON.left, y + ICON.top, ICON.size, theme.text);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.bright;
  ctx.font = `${kindSize(row.kind)}px ${theme.mono}`;
  ctx.fillText(fit(ctx, row.kind, PART.w - TEXT_X - PAD), x + TEXT_X, y + 34);
  if (state) {
    ctx.fillStyle = stateColor(state.state, theme);
    ctx.font = `${TEXT.world}px ${theme.mono}`;
    ctx.fillText(state.state, x + TEXT_X, y + 50);
    // What holds the part comes before how many questions it has open.
    const line = note ?? (marks.asking === '' ? null : marks.asking);
    if (line) {
      ctx.fillStyle = note ? (state.state === 'held' ? stateColor('held', theme) : theme.muted) : theme.amber;
      ctx.font = `${TEXT.world}px ${theme.mono}`;
      ctx.fillText(fit(ctx, line, PART.w - TEXT_X - PAD - (tank ? GAUGE.part.w + 36 : 0)), x + TEXT_X, y + 63);
    }
    if (marks.access !== '' && !marks.conflict) {
      ctx.fillStyle = theme.muted;
      ctx.font = `${TEXT.world}px ${theme.mono}`;
      ctx.textAlign = 'right';
      ctx.fillText(fit(ctx, marks.access, PART.w - TEXT_X - PAD - 54), x + PART.w - PAD, y + 50);
      ctx.textAlign = 'left';
    }
    drawLight(ctx, x + PART.w - PAD - LIGHT / 2, y + 14, state.state, theme, k);
    ctx.fillStyle = theme.muted;
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x + STRIPE.w, y + PART.h - METER.h - 1, PART.w - STRIPE.w - 1, METER.h);
    ctx.globalAlpha = 1;
    if (state.progress > 0) {
      ctx.fillStyle = theme.green;
      ctx.fillRect(x + STRIPE.w, y + PART.h - METER.h - 1, (PART.w - STRIPE.w - 1) * state.progress, METER.h);
    }
  }
  if (marks.context) {
    const past = contextPast(marks.context);
    ctx.fillStyle = past ? theme.red : theme.muted;
    ctx.font = `${TEXT.world}px ${theme.mono}`;
    ctx.fillText('context', x + TEXT_X, y + 18);
    drawContextGauge(ctx, x + TEXT_X + 52, y + 13, marks.context, theme, k);
  }
  if (marks.conflict) {
    const gap = 7;
    ctx.strokeStyle = theme.red;
    ctx.lineWidth = 2 / k;
    ctx.strokeRect(x - gap, y - gap, PART.w + 2 * gap, PART.h + 2 * gap);
    ctx.fillStyle = theme.red;
    ctx.font = `${TEXT.world}px ${theme.mono}`;
    ctx.textAlign = 'right';
    ctx.fillText(CONFLICT_WORD, x + PART.w - PAD, y + 50);
    ctx.textAlign = 'left';
  }
  ctx.fillStyle = theme.muted;
  ctx.font = `${TEXT.world}px ${theme.mono}`;
  ctx.textAlign = 'right';
  if (id !== null) ctx.fillText(`#${id}`, x + PART.w - PAD - LIGHT - 6, y + 18);
  ctx.textAlign = 'left';
  if (!tank) return;
  const { w, h } = GAUGE.part;
  const gaugeX = x + PART.w - PAD - w;
  const gaugeY = y + PART.h - 15;
  drawGauge(ctx, gaugeX, gaugeY, w, h, share(tank.level, tank.size), theme, k);
  ctx.fillStyle = theme.muted;
  ctx.font = `${TEXT.world}px ${theme.mono}`;
  ctx.textAlign = 'right';
  ctx.fillText('tank', gaugeX - 6, gaugeY + h + 1);
  ctx.textAlign = 'left';
}

/** How a port looks: at rest, reachable by the wire being drawn, or the one that wire would join. */
export type PortState = 'idle' | 'open' | 'aim';

/** A port is a small square this many world pixels across, whatever it carries: the wire into it says that. */
const MARK = 6;

/**
 * Draws a part's ports where `portPoints` puts them. `state` says how each looks, by port name;
 * a port in `lit` is a signal input that reads 1 or more, drawn filled so a hold or a select reads from a still frame.
 */
export function drawPorts(ctx: CanvasRenderingContext2D, at: Point, row: PartRow, state: ReadonlyMap<string, PortState>, lit: ReadonlySet<string>, theme: Theme, k: number): void {
  ctx.lineWidth = 1 / k;
  for (const port of portPoints(at, row.ports)) {
    const mode = state.get(port.name) ?? 'idle';
    ctx.beginPath();
    ctx.rect(port.x - MARK / 2, port.y - MARK / 2, MARK, MARK);
    ctx.fillStyle = mode === 'aim' ? theme.focus : lit.has(port.name) ? theme.amber : theme.fill;
    ctx.fill();
    ctx.strokeStyle = mode === 'idle' ? theme.muted : theme.focus;
    ctx.stroke();
  }
}

/**
 * Writes a part's port names where `nameSpots` puts them: every one while `named` (the pointer is over the part, or it
 * is selected), and else only on the ports a wire being drawn could join. The board writes them after its wires and
 * items, each on a plate of the board's own color, so no wire or item is ever drawn over one. A name that would cross
 * the edge of `shown`, what the canvas shows, is written over the body on the board's side of its port.
 */
export function drawPortNames(ctx: CanvasRenderingContext2D, at: Point, row: PartRow, state: ReadonlyMap<string, PortState>, named: boolean, shown: Span, theme: Theme): void {
  ctx.font = `${TEXT.world}px ${theme.mono}`;
  for (const spot of nameSpots(at, row.ports, shown)) {
    const mode = state.get(spot.name) ?? 'idle';
    if (!named && mode === 'idle') continue;
    plateText(ctx, spot.name, spot.x, spot.y, spot.align, mode === 'idle' ? theme.muted : theme.bright, theme);
  }
}

/** Writes one line of board text with its baseline at (x, y) on a plate of the board's color, in the font already set. */
export function plateText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, align: 'left' | 'right', color: string, theme: Theme): void {
  const width = ctx.measureText(text).width;
  const left = align === 'left' ? x : x - width;
  ctx.fillStyle = theme.ground;
  ctx.fillRect(left - PORT_NAME.pad / 2, y - PORT_NAME.ascent, width + PORT_NAME.pad, PORT_NAME.ascent + PORT_NAME.descent);
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, left, y);
}
