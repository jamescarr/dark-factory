/**
 * Checks icon path data. A path is bad when it uses a command other than M, L, H, V, A, C or Z
 * (upper case: every point is absolute), has the wrong number of numbers for a command, or leaves
 * the 24 by 24 grid. An arc counts by the curve it draws, not only by its end points.
 * Pure, so the headless check and the tests run it without a DOM.
 */

export const GRID = 24;

/** How many numbers each command takes; a command may repeat its set. */
const ARITY: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, A: 7, C: 6, Z: 0 };

const TOKEN = /([A-Za-z])|(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)|[\s,]+|(.)/gy;
const EPS = 1e-9;

type Pt = readonly [number, number];

function inGrid([x, y]: Pt): boolean {
  return x >= -EPS && x <= GRID + EPS && y >= -EPS && y <= GRID + EPS;
}

/** Points along an arc, by the endpoint-to-centre conversion of the SVG specification (F.6.5). */
function arcPoints(from: Pt, [rx0, ry0, turn, large, sweep, x, y]: readonly number[]): Pt[] {
  let rx = Math.abs(rx0 as number);
  let ry = Math.abs(ry0 as number);
  const [x1, y1] = from;
  if (rx === 0 || ry === 0 || (x1 === x && y1 === y)) return [[x as number, y as number]];
  const phi = ((turn as number) * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - (x as number)) / 2;
  const dy = (y1 - (y as number)) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const scale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (scale > 1) {
    rx *= Math.sqrt(scale);
    ry *= Math.sqrt(scale);
  }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const root = Math.sqrt(Math.max(0, num / den)) * (large === sweep ? -1 : 1);
  const cxp = (root * rx * y1p) / ry;
  const cyp = (-root * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + (x as number)) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + (y as number)) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const start = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let sweepBy = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && sweepBy > 0) sweepBy -= 2 * Math.PI;
  if (sweep && sweepBy < 0) sweepBy += 2 * Math.PI;
  const STEPS = 32;
  const points: Pt[] = [];
  for (let i = 1; i <= STEPS; i++) {
    const t = start + (sweepBy * i) / STEPS;
    points.push([cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]);
  }
  return points;
}

/** Why `d` is not a good icon path, or null when it is good. */
export function pathFault(d: string): string | null {
  TOKEN.lastIndex = 0;
  let command = '';
  let args: number[] = [];
  let first = true;
  let at: Pt = [0, 0];
  let begin: Pt = [0, 0];
  let drawn = false;
  let sets = 0;

  const finish = (): string | null => {
    if (command === '') return null;
    const need = ARITY[command] as number;
    if (need === 0) {
      if (args.length > 0) return `${command} takes no numbers`;
      at = begin;
      return null;
    }
    return args.length === 0 && sets > 0 ? null : `${command} needs ${need} numbers at a time`;
  };
  const take = (): string | null => {
    // Called whenever `args` holds a full set for the open command.
    const need = ARITY[command] as number;
    if (need === 0 || args.length !== need) return null;
    const a = args;
    args = [];
    let points: Pt[];
    if (command === 'H') points = [[a[0] as number, at[1]]];
    else if (command === 'V') points = [[at[0], a[0] as number]];
    else if (command === 'A') points = arcPoints(at, a);
    else if (command === 'C') points = [[a[0] as number, a[1] as number], [a[2] as number, a[3] as number], [a[4] as number, a[5] as number]];
    else points = [[a[0] as number, a[1] as number]];
    for (const p of points) if (!inGrid(p)) return `${command} leaves the 24 by 24 grid at ${p[0].toFixed(2)} ${p[1].toFixed(2)}`;
    const end = points[points.length - 1] as Pt;
    if (command === 'M') {
      begin = end;
      command = 'L';
    }
    at = end;
    drawn = true;
    sets++;
    return null;
  };

  let m: RegExpExecArray | null;
  while (TOKEN.lastIndex < d.length && (m = TOKEN.exec(d))) {
    if (m[3] !== undefined) return `unexpected "${m[3]}"`;
    if (m[1] !== undefined) {
      const bad = finish();
      if (bad) return bad;
      if (!(m[1] in ARITY)) return `command ${m[1]} is not one of M, L, H, V, A, C, Z`;
      if (first && m[1] !== 'M') return 'a path starts with M';
      first = false;
      command = m[1];
      args = [];
      sets = 0;
      if (command === 'Z') {
        const closed = finish();
        if (closed) return closed;
      }
    } else if (m[2] !== undefined) {
      if (command === '' || command === 'Z') return 'a number with no command';
      const value = Number(m[2]);
      const slot = args.length;
      if (command === 'A' && (slot === 3 || slot === 4) && value !== 0 && value !== 1) return 'an arc flag is 0 or 1';
      args.push(value);
      const bad = take();
      if (bad) return bad;
    }
  }
  const bad = finish();
  if (bad) return bad;
  return drawn ? null : 'a path draws nothing';
}
