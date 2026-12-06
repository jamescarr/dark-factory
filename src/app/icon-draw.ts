/**
 * Draws an icon two ways from the same path data: on the canvas as a `Path2D`, and in the DOM as an
 * inline `<svg>`. Both stroke 1.5 px with square caps and no fill. The canvas icon takes a color;
 * the DOM icon takes the current text color of the element it sits in.
 */
import type { Icon } from './icons';

/** The stroke of every icon, in pixels of its 24 pixel grid. */
export const STROKE = 1.5;

const GRID = 24;
const SVG_NS = 'http://www.w3.org/2000/svg';
const PATHS = new Map<string, Path2D>();

/** The icon's outline for a canvas. Built once per icon. */
export function iconPath(icon: Icon): Path2D {
  let path = PATHS.get(icon.name);
  if (!path) PATHS.set(icon.name, (path = new Path2D(icon.d)));
  return path;
}

/** Strokes `icon` with its top-left corner at (x, y), `size` pixels across, in `color`. */
export function drawIcon(ctx: CanvasRenderingContext2D, icon: Icon, x: number, y: number, size: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / GRID, size / GRID);
  ctx.strokeStyle = color;
  // The stroke is 1.5 px of the 24 px grid whatever the size, so it scales with the icon.
  ctx.lineWidth = STROKE;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';
  ctx.stroke(iconPath(icon));
  ctx.restore();
}

/** An inline `<svg>` of `icon`, `size` pixels across, stroked in the current text color. It is decoration: a screen reader skips it. */
export function iconSvg(icon: Icon, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${GRID} ${GRID}`);
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(STROKE));
  svg.setAttribute('stroke-linecap', 'square');
  svg.setAttribute('stroke-linejoin', 'miter');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', icon.d);
  svg.append(path);
  return svg;
}
