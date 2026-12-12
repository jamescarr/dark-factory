/**
 * Where each item is drawn, and what a player may be told of one. Pure: lines of items in,
 * positions and words out. A queue grows left from its input port along the wire's line, the work
 * of a part sits in the bottom strip of its body, and the items at an output grow right from its
 * port. The changes a join holds sit in that strip too, a group for each plan, with how many of its
 * pieces have come. A line draws at most `ITEM.max` items, which fit the room a tile keeps beside it (`ROOM.side`), and
 * writes its count over the end of the line nearest the port, so the count stays clear of the next tile; while the port's
 * name shows there, the count moves past it. A count keeps `ITEM.clear` from every wire on the board and never covers a
 * port name that shows or another count: where its place over the line is taken, it goes under the line. At the edge of
 * what the canvas shows a line draws only the items that fit inside it, and its count is kept inside too. An item that gave up
 * waits at its part's `gave up` output and is marked there. It names no part kind and reads nothing
 * of an item but what the readings interface gives.
 */
import { OUTCOMES, type ItemType } from '../engine/item';
import type { LineReading, Place, PlanMark, Reading } from '../engine/readings';
import { text as written } from './format';
import { PART, PORT_NAME, UNBOUNDED, boxToPath, nameInside, plateSpan, type Point, type Rect, type Span } from './geometry';

/**
 * Placeholders until the balance bullet, in world pixels except `max`, a count of glyphs per line.
 * `lead` is the room between a port and its line of items, past the turn a wire makes there (`WIRE.stub`); `group` is the room
 * between two groups of pieces in a join's strip; a letter of a count is at most `char` wide; the bar that closes a full queue
 * stands `bar` past its last item; `clear` is the least room between the plate of a count and a wire's path, no less than an
 * arrowhead spreads either side of its wire (`ARROW.half`), so a count clears the arrowhead too.
 */
export const ITEM = { size: 7, gap: 3, lead: 22, group: 14, char: 7, max: 7, reach: 8, inset: 12, strip: 12, bar: 3, clear: 4 } as const;

const STEP = ITEM.size + ITEM.gap;

export interface Spot {
  readonly id: number;
  readonly type: ItemType;
  readonly place: Place;
  readonly part: number;
  readonly port: string;
  /** The centre of the glyph. */
  readonly x: number;
  readonly y: number;
  /** The plan the item is a piece of, when it is one. */
  readonly plan?: PlanMark;
}

/**
 * A count written beside a line. `waiting` is amber and `failed` red; a full queue also gets a bar across its line at `bar`.
 * A count beside a port's line is `lifted`, written on a plate with its baseline at `y`: the baseline of the port's name, so it
 * sits clear of the wire and the items on it, over the end of the row nearest the port, or past the port's name while that
 * shows. Where that would cross the edge of what the canvas shows or the next tile it is pulled in to end there, or, while the
 * port's name shows, written over the body on the board's side of the port and its name. Where a wire, a port name that shows
 * or another count is in the way there, it is written as far under its line, at the end of the row nearest the port. The count
 * of a line inside a body is centred on `y`, past the end of its row.
 */
export interface Label {
  readonly text: string;
  readonly tone: 'muted' | 'waiting' | 'failed';
  readonly align: 'left' | 'right';
  readonly x: number;
  readonly y: number;
  readonly lifted: boolean;
  readonly bar: Point | null;
}

export interface Laid {
  readonly spots: Spot[];
  readonly labels: Label[];
}

/** A port as the board draws it; `label` is the baseline its name is written at, `lift` above its wire when not given. */
export interface PlacedPort {
  readonly part: number;
  readonly name: string;
  readonly dir: 'in' | 'out';
  readonly x: number;
  readonly y: number;
  readonly label?: number;
}

/** A count beside a port, placed once every line is laid (see `placeCounts`). */
interface Count {
  readonly pin: PlacedPort;
  readonly way: 1 | -1;
  /** World pixels from the port to the edge of what the canvas shows that its line grows toward. */
  readonly room: number;
  /** Whether the port's name is written now. */
  readonly said: boolean;
  readonly text: string;
  readonly tone: Label['tone'];
  readonly bar: Point | null;
}

/**
 * Positions for every item in `lines`. A line whose part or port is not on the board is skipped. `named` says whether a
 * port's name is written now, so the count beside its line moves past it. `shown` is what the canvas shows: a line at a port
 * draws only the items that fit inside it, and keeps its count inside it. A port already past that edge is laid as if there
 * were none. `wires` are the paths of the wires on the board, which every count beside a port keeps clear of.
 */
export function layItems(
  lines: readonly LineReading[],
  bodies: ReadonlyMap<number, Rect>,
  ports: readonly PlacedPort[],
  named: (part: number, port: string) => boolean = () => false,
  shown: Span = UNBOUNDED,
  wires: readonly (readonly Point[])[] = [],
): Laid {
  const spots: Spot[] = [];
  /** The labels in line order; a count beside a port stands in until it is placed. */
  const laid: (Label | Count)[] = [];
  /** How far along its strip each join's next group of pieces starts. */
  const strip = new Map<number, number>();
  const portOf = (part: number, dir: 'in' | 'out', name: string) => ports.find(p => p.part === part && p.dir === dir && p.name === name);
  for (const line of lines) {
    const { part, port, place } = line;
    if (line.items.length === 0) continue;
    let origin: Point;
    let way: 1 | -1 = 1;
    let pin: PlacedPort | undefined;
    /** World pixels from the port to the edge of what the canvas shows that its line grows toward: none for a line in a body. */
    let room = Infinity;
    if (place === 'in work' || place === 'joining') {
      const body = bodies.get(part);
      if (!body) continue;
      origin = { x: body.x + ITEM.inset + ITEM.size / 2 + (place === 'joining' ? (strip.get(part) ?? 0) : 0), y: body.y + PART.h - ITEM.strip };
    } else {
      pin = portOf(part, place === 'queued' ? 'in' : 'out', port);
      if (!pin) continue;
      way = place === 'queued' ? -1 : 1;
      origin = { x: pin.x + way * ITEM.lead, y: pin.y };
      const reach = way === 1 ? shown.right - pin.x : pin.x - shown.left;
      if (reach >= 0) room = reach;
    }
    const full = place === 'queued' && line.count >= line.size;
    // Only the items that end inside the edge are drawn, and the bar that closes a full queue with them.
    const tail = ITEM.size / 2 + (full ? ITEM.bar + 1 : 0);
    const drawn = Math.min(line.items.length, Math.max(0, Math.floor((room - ITEM.lead - tail) / STEP) + 1));
    for (let i = 0; i < drawn; i++) {
      const item = line.items[i]!;
      spots.push({ id: item.id, type: item.type, place, part, port, x: origin.x + way * i * STEP, y: origin.y, ...(item.plan ? { plan: item.plan } : {}) });
    }
    const end = origin.x + way * ((drawn - 1) * STEP + ITEM.size / 2);
    const gave = gaveUp(line);
    const stale = place === 'joining' && line.items[0]!.plan?.stale === true;
    const text = gave
      ? `${line.count} gave up`
      : place === 'joining'
        ? `${line.count} of ${line.size}${stale ? ', stale' : ''}`
        : place === 'queued'
          ? `${line.count}/${line.size}${full ? ' full' : ''}`
          : place === 'held'
            ? `${line.count} for you`
            : line.count > drawn
              ? String(line.count)
              : '';
    if (text === '') continue;
    if (place === 'joining') strip.set(part, (strip.get(part) ?? 0) + (drawn - 1) * STEP + ITEM.size + ITEM.gap + ITEM.char * text.length + ITEM.group);
    const tone = gave ? 'failed' : full || place === 'held' || stale ? 'waiting' : 'muted';
    const bar = full && drawn > 0 ? { x: end + way * ITEM.bar, y: origin.y } : null;
    const align = way === 1 ? 'left' : 'right';
    if (!pin) {
      // A join's count keeps clear of the ring an item is lit with.
      laid.push({ text, tone, align, x: end + way * (place === 'joining' ? 10 : 4), y: origin.y, lifted: false, bar });
      continue;
    }
    laid.push({ pin, way, room, said: named(part, port), text, tone, bar });
  }
  const counts = placeCounts(
    laid.filter((l): l is Count => 'pin' in l),
    bodies,
    ports.filter(p => named(p.part, p.name)),
    shown,
    wires,
  );
  return { spots, labels: laid.map(l => ('pin' in l ? counts.get(l)! : l)) };
}

/** The box the plate under `length` letters of board text covers, written at `x` with its baseline at `y` (see `plateSpan`). */
function plateBox(x: number, align: 'left' | 'right', length: number, y: number): Rect {
  const { left, right } = plateSpan(x, align, length);
  return { x: left, y: y - PORT_NAME.ascent, w: right - left, h: PORT_NAME.ascent + PORT_NAME.descent };
}

/** The box the plate under a lifted count covers, in world pixels. */
export function countBox(label: Label): Rect {
  return plateBox(label.x, label.align, label.text.length, label.y);
}

/** The box the plate under a port's name covers where `nameSpots` writes it. */
function nameBox(port: PlacedPort, shown: Span): Rect {
  const over = nameInside(port, shown);
  const out = port.dir === 'out' ? 1 : -1;
  return plateBox(port.x + (over ? -out : out) * PORT_NAME.gap, (port.dir === 'out') !== over ? 'left' : 'right', port.name.length, port.label ?? port.y - PORT_NAME.lift);
}

/** World pixels from a port to the nearest other body that a box from `top` to `bottom` beside it runs into, the way its line grows. */
function reachBody(pin: PlacedPort, way: 1 | -1, top: number, bottom: number, bodies: ReadonlyMap<number, Rect>): number {
  let reach = Infinity;
  for (const [id, b] of bodies) {
    if (id === pin.part || b.y >= bottom || b.y + b.h <= top) continue;
    const gap = way === 1 ? b.x - pin.x : pin.x - (b.x + b.w);
    if (gap >= 0) reach = Math.min(reach, gap);
  }
  return reach;
}

/**
 * Where each count beside a port is written, top to bottom across the board. Its first place is over its line (see `Label`);
 * where a wire comes nearer that than `ITEM.clear`, or a port name in `names` or a count already placed covers part of it,
 * it goes as far under the line. Where neither is free the first place stands.
 */
function placeCounts(counts: readonly Count[], bodies: ReadonlyMap<number, Rect>, names: readonly PlacedPort[], shown: Span, wires: readonly (readonly Point[])[]): Map<Count, Label> {
  const placed = new Map<Count, Label>();
  const taken = names.map(port => nameBox(port, shown));
  // Free: no wire nearer than `ITEM.clear`, and no plate taken that it shares more than an edge with.
  const free = (box: Rect) =>
    taken.every(t => !(t.x < box.x + box.w && box.x < t.x + t.w && t.y < box.y + box.h && box.y < t.y + t.h)) && wires.every(path => boxToPath(box, path) >= ITEM.clear);
  const lead = ITEM.lead - ITEM.size / 2;
  for (const count of [...counts].sort((a, b) => a.pin.y - b.pin.y)) {
    const { pin, way, room, said, text, tone, bar } = count;
    const over = nameInside(pin, shown);
    // Past the port's name while it is written outside the body; past the name too where the count goes over the body.
    const name = PORT_NAME.gap + PORT_NAME.char * pin.name.length + PORT_NAME.pad + 2;
    const width = ITEM.char * text.length + PORT_NAME.pad / 2;
    const align = way === 1 ? 'left' : 'right';
    const at = (y: number, past: number): Label => {
      const space = Math.min(room, reachBody(pin, way, y - PORT_NAME.ascent, y + PORT_NAME.descent, bodies));
      if (past + width <= space) return { text, tone, align, x: pin.x + way * past, y, lifted: true, bar };
      if (said) return { text, tone, align: way === 1 ? 'right' : 'left', x: pin.x - way * (over ? name : PORT_NAME.gap), y, lifted: true, bar };
      return { text, tone, align, x: pin.x + way * (space - width), y, lifted: true, bar };
    };
    const above = pin.label ?? pin.y - PORT_NAME.lift;
    // Under the line its plate keeps the room from the line it keeps over it.
    const under = 2 * pin.y - above + PORT_NAME.ascent - PORT_NAME.descent;
    const first = at(above, said && !over ? name : lead);
    const second = at(under, lead);
    const label = free(countBox(first)) || !free(countBox(second)) ? first : second;
    taken.push(countBox(label));
    placed.set(count, label);
  }
  return placed;
}

/** The spot nearest `at` within `reach`; the later of equals, as it is drawn on top. */
export function itemAt(spots: readonly Spot[], at: Point, reach: number): Spot | null {
  let best: Spot | null = null;
  let far = reach;
  for (const spot of spots) {
    const d = Math.hypot(spot.x - at.x, spot.y - at.y);
    if (d <= far) {
      best = spot;
      far = d;
    }
  }
  return best;
}

/** What a player reads of an item. */
export interface ItemNote {
  readonly title: string;
  readonly where: string;
  readonly facts: readonly Reading[];
}

/** The outcome port an item leaves by when its tank is empty. */
const GAVE_UP = OUTCOMES[2];

/** True for a line of items, or a row of what waits, that left its part by the `gave up` port and has not moved on. */
export function gaveUp(line: { readonly place: string; readonly port: string }): boolean {
  return (line.place === 'held' || line.place === 'leaving') && line.port === GAVE_UP;
}

/**
 * How full to draw the gauge under an item, from 0 to 1, or null when it has none: an item with no
 * tank, and an item held for the player that did not give up (its tank went back to the root).
 */
export function gaugeOf(spot: { readonly place: Place; readonly port: string }, tank: { readonly level: number; readonly size: number } | null): number | null {
  if (!tank || (spot.place === 'held' && !gaveUp(spot))) return null;
  return !(tank.size > 0) || !(tank.level > 0) ? 0 : Math.min(1, tank.level / tank.size);
}

/** Who failed a change: the part whose gate did (which may have been removed since), or that no gate looked at it and only the player's own read did. */
export function failedBy(gate: number, nameOf: (part: number) => string): string {
  if (gate === 0) return 'no gate looked at it';
  return nameOf(gate) === '' ? 'at a gate that was removed' : `at ${nameOf(gate)}`;
}

/** Typed by place, so a new place cannot ship without words. */
const WHERE: Record<Place, (part: string, port: string) => string> = {
  queued: (part, port) => `Queued at ${part}, ${port}`,
  'in work': part => `In work at ${part}`,
  leaving: (part, port) => (port === GAVE_UP ? `Gave up at ${part}, waiting to leave` : `Waiting to leave ${part}, ${port}`),
  held: (part, port) => (port === GAVE_UP ? `Gave up at ${part}, waiting for you` : `Waiting for you at ${part}, ${port}`),
  joining: part => `Held at ${part}, for the rest of its plan`,
};

const HEAD = new Set(['type', 'number', 'place', 'part', 'port']);

/** An item's readings as words; null when they do not say what it is and where. The tank's level and size read as one fact, and so do a plan's number, its pieces and whether it is stale. */
export function describeItem(readings: readonly Reading[], nameOf: (part: number) => string): ItemNote | null {
  const get = (key: string) => readings.find(r => r.key === key)?.value;
  const type = get('type');
  const number = get('number');
  const place = get('place');
  const part = get('part');
  const port = get('port');
  if (typeof type !== 'string' || typeof number !== 'number' || typeof place !== 'string' || typeof part !== 'number' || typeof port !== 'string') return null;
  const words = WHERE[place as Place];
  if (!words) return null;
  const size = get('tank size');
  const pieces = get('plan pieces');
  const stale = get('stale') === 'yes';
  return {
    title: `${type.charAt(0).toUpperCase()}${type.slice(1)} ${number}`,
    where: words(nameOf(part), port),
    facts: readings
      .filter(r => !HEAD.has(r.key) && r.key !== 'tank size' && r.key !== 'plan pieces' && r.key !== 'stale')
      .map(r => {
        if (r.key === 'tank' && typeof r.value === 'number' && typeof size === 'number') return { key: 'tank', value: `${written(r.value)} of ${written(size)} tokens` };
        if (r.key === 'failed at' && typeof r.value === 'number') return { key: 'failed', value: failedBy(r.value, nameOf) };
        if (r.key === 'plan' && typeof r.value === 'number' && typeof pieces === 'number') return { key: 'plan', value: `${r.value}, ${pieces} pieces${stale ? ', stale' : ''}` };
        return r;
      }),
  };
}
