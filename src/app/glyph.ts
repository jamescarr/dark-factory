/**
 * Draws an item and the count beside a line of them. The shape says what the item is and works
 * without color: a square for a ticket, a diamond for a change, a triangle for a release, a circle for a request. Hollow
 * is waiting and solid is being worked on.
 */
import type { ItemType } from '../engine/item';
import type { Theme } from './body';
import { ITEM, type Label } from './items';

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

/** One item centred on (x, y). `ringed` is the item the player is looking at. */
export function drawItem(ctx: CanvasRenderingContext2D, x: number, y: number, type: ItemType, solid: boolean, ringed: boolean, theme: Theme, k: number): void {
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
  if (!ringed) return;
  ctx.beginPath();
  ctx.arc(x, y, r + 5, 0, Math.PI * 2);
  ctx.lineWidth = 1 / k;
  ctx.strokeStyle = theme.focus;
  ctx.stroke();
}

/** The count beside a line, with the bar that closes a full queue. Amber waits, red gave up. */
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
  ctx.font = `10px ${theme.mono}`;
  ctx.textAlign = label.align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = tone;
  ctx.fillText(label.text, label.x, label.y);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
