/**
 * Draws an item and the count beside a line of them. The shape says what the item is and works
 * without color: a square for a ticket, a diamond for a change, a triangle for a release, a circle for a request. Hollow
 * is waiting and solid is being worked on. The item being looked at has a ring, and the rest of its plan a dashed one.
 * The pieces of a plan share a bar above their line (see `plans.ts`).
 */
import type { ItemType } from '../engine/item';
import { plateText, type Theme } from './body';
import { TEXT } from './geometry';
import { ITEM, type Label } from './items';
import { barWords, type PlanBar } from './plans';

type Shape = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number) => void;

/** Typed by item type, so a new type cannot ship without a shape. */
const SHAPES: Record<ItemType, Shape> = {
  ticket: (ctx, x, y, r) => ctx.rect(x - r, y - r, 2 * r, 2 * r),
  change: (ctx, x, y, r) => {
    const d = r * 1.3;
    ctx.moveTo(x, y - d);
    ctx.lineTo(x + d, y);
    ctx.lineTo(x, y + d);
    ctx.lineTo(x - d, y);
    ctx.closePath();
  },
  release: (ctx, x, y, r) => {
    ctx.moveTo(x, y - r * 1.2);
    ctx.lineTo(x + r * 1.1, y + r);
    ctx.lineTo(x - r * 1.1, y + r);
    ctx.closePath();
  },
  request: (ctx, x, y, r) => {
    ctx.moveTo(x + r * 1.1, y);
    ctx.arc(x, y, r * 1.1, 0, Math.PI * 2);
  },
};

/** Magenta and yellow name an item's class and nothing else. Typed by item type. */
const COLORS: Record<ItemType, (theme: Theme) => string> = {
  ticket: theme => theme.magenta,
  change: theme => theme.yellow,
  release: theme => theme.bright,
  request: theme => theme.green,
};

/** A ring round an item: the one the player is looking at, or a piece of the plan of that one. */
export type Ring = 'none' | 'looked' | 'lit';

/** One item centred on (x, y), with the `ring` it is looked at by. */
export function drawItem(ctx: CanvasRenderingContext2D, x: number, y: number, type: ItemType, solid: boolean, ring: Ring, theme: Theme, k: number): void {
  const r = ITEM.size / 2;
  ctx.beginPath();
  SHAPES[type](ctx, x, y, r);
  ctx.lineWidth = 1.5 / k;
  ctx.strokeStyle = COLORS[type](theme);
  if (solid) {
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  } else {
    ctx.fillStyle = theme.fill;
    ctx.fill();
    ctx.stroke();
  }
  if (ring === 'none') return;
  ctx.beginPath();
  ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  ctx.lineWidth = 1 / k;
  ctx.strokeStyle = theme.focus;
  if (ring === 'lit') ctx.setLineDash([3 / k, 2 / k]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** A plan's bar: muted, cyan while its plan is lit, amber when it has gone stale; the words over it say which plan and stale where there is room. */
export function drawPlanBar(ctx: CanvasRenderingContext2D, bar: PlanBar, lit: boolean, theme: Theme, k: number): void {
  const color = bar.stale ? theme.amber : lit ? theme.focus : theme.muted;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5 / k;
  ctx.beginPath();
  ctx.moveTo(bar.x0, bar.y);
  ctx.lineTo(bar.x1, bar.y);
  ctx.stroke();
  const words = barWords(bar, lit);
  if (words === '') return;
  ctx.font = `${TEXT.world}px ${theme.mono}`;
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(words, bar.x0, bar.y - 3);
}

/** The count beside a line, with the bar that closes a full queue. Amber waits, red gave up. A lifted count is written on a plate, as a port's name is. */
export function drawLabel(ctx: CanvasRenderingContext2D, label: Label, theme: Theme, k: number): void {
  const tone = label.tone === 'waiting' ? theme.amber : label.tone === 'failed' ? theme.red : theme.muted;
  if (label.bar) {
    ctx.strokeStyle = tone;
    ctx.lineWidth = 2 / k;
    ctx.beginPath();
    ctx.moveTo(label.bar.x, label.bar.y - ITEM.size);
    ctx.lineTo(label.bar.x, label.bar.y + ITEM.size);
    ctx.stroke();
  }
  ctx.font = `${TEXT.world}px ${theme.mono}`;
  if (label.lifted) {
    plateText(ctx, label.text, label.x, label.y, label.align, tone, theme);
    return;
  }
  ctx.textAlign = label.align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone;
  ctx.fillText(label.text, label.x, label.y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
