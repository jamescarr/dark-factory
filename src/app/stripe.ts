/**
 * The stripe of a role: a pattern of lines that tells a part's role without color. One pattern per
 * role, drawn on the left edge of a machine tile and beside the role's heading in the rail. The
 * patterns are lines in an 8 by 8 cell that repeats down the stripe, so the canvas and the DOM draw
 * the same marks.
 */
import type { Role } from '../engine/part';

/** The stripe is this many pixels wide, and its cell this many pixels on a side. */
export const STRIPE = { w: 8, cell: 8 } as const;

type Segment = readonly [x1: number, y1: number, x2: number, y2: number];

/** Typed by role, so a role cannot ship without a pattern. Source: lines across. Worker: slanted. Gate: upright. Sensor: crossed. Controller: dashes. */
const PATTERNS: Record<Role, readonly Segment[]> = {
  source: [[0, 2, 8, 2], [0, 6, 8, 6]],
  worker: [[-2, 10, 10, -2], [-2, 6, 6, -2]],
  gate: [[2, 0, 2, 8], [6, 0, 6, 8]],
  sensor: [[-2, 10, 10, -2], [-2, -2, 10, 10]],
  controller: [[1, 2, 3, 2], [5, 2, 7, 2], [1, 6, 3, 6], [5, 6, 7, 6]],
};

/** The marks of `role`'s stripe for a stripe `height` pixels tall, from its top-left corner, in pixels. Marks may reach past the stripe: clip to it. */
export function stripeMarks(role: Role, height: number): Segment[] {
  const out: Segment[] = [];
  for (let top = 0; top < height; top += STRIPE.cell) {
    for (const [x1, y1, x2, y2] of PATTERNS[role]) out.push([x1, y1 + top, x2, y2 + top]);
  }
  return out;
}

/** Strokes `role`'s stripe in `color` into the box at (x, y), `STRIPE.w` wide and `height` tall; `width` is the line width. */
export function drawStripe(ctx: CanvasRenderingContext2D, role: Role, x: number, y: number, height: number, color: string, width: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, STRIPE.w, height);
  ctx.clip();
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of stripeMarks(role, height)) {
    ctx.moveTo(x + x1, y + y1);
    ctx.lineTo(x + x2, y + y2);
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'butt';
  ctx.stroke();
  ctx.restore();
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** An inline `<svg>` of `role`'s stripe, `height` pixels tall, stroked in the current text color. Decoration: a screen reader skips it. */
export function stripeSvg(role: Role, height: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${STRIPE.w} ${height}`);
  svg.setAttribute('width', String(STRIPE.w));
  svg.setAttribute('height', String(height));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.25');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', stripeMarks(role, height).map(([x1, y1, x2, y2]) => `M${x1} ${y1}L${x2} ${y2}`).join(''));
  svg.append(path);
  return svg;
}
