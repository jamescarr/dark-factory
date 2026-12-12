import { describe, expect, test } from 'bun:test';
import { Flights, FLIGHT } from '../../src/app/flights';
import { ARROW, MIN_ZOOM, PART, PORT_NAME, ROOM, TEXT, WIRE, boxToPath, fitView, plateSpan, pointAlong, portPoints, route, zoomAt, type Point, type Rect, type Span } from '../../src/app/geometry';
import { ITEM, countBox, describeItem, itemAt, layItems, type Label, type Laid, type PlacedPort } from '../../src/app/items';
import { RULES } from '../../src/engine/catalog';
import type { LineReading } from '../../src/engine/readings';

const body: Rect = { x: 100, y: 50, w: PART.w, h: PART.h };
const bodies = new Map([[1, body]]);
const ports: PlacedPort[] = [
  { part: 1, name: 'in', dir: 'in', x: 100, y: 86 },
  { part: 1, name: 'done', dir: 'out', x: 100 + PART.w, y: 86 },
];
const ids = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i, type: 'change' as const }));
const line = (place: LineReading['place'], port: string, count: number, size: number, shown = Math.min(count, ITEM.max)): LineReading => ({
  part: 1,
  port,
  place,
  count,
  size,
  items: ids(shown),
});

describe('where items are drawn', () => {
  test('a queue grows left from its input along the wire, oldest nearest the port, and reads its count over its size', () => {
    const { spots, labels } = layItems([line('queued', 'in', 3, 4)], bodies, ports);
    expect(spots.map(s => s.id)).toEqual([1, 2, 3]);
    expect(spots.every(s => s.y === 86)).toBe(true);
    expect(spots[0]!.x).toBe(100 - ITEM.lead);
    expect(spots[1]!.x).toBeLessThan(spots[0]!.x);
    expect(labels.map(l => [l.text, l.tone, l.bar])).toEqual([['3/4', 'muted', null]]);
  });

  test('a full queue reads full, in the waiting tone, with a bar across its line', () => {
    const { labels } = layItems([line('queued', 'in', 4, 4)], bodies, ports);
    expect(labels).toHaveLength(1);
    expect(labels[0]!.text).toBe('4/4 full');
    expect(labels[0]!.tone).toBe('waiting');
    expect(labels[0]!.bar).not.toBeNull();
  });

  test('items held at an unwired output pile to the right of it and say how many wait for the player', () => {
    const { spots, labels } = layItems([line('held', 'done', 12, 0)], bodies, ports);
    expect(spots).toHaveLength(ITEM.max);
    expect(spots.every(s => s.place === 'held' && s.x > 100 + PART.w)).toBe(true);
    expect(labels.map(l => [l.text, l.tone])).toEqual([['12 for you', 'waiting']]);
  });

  test('work sits inside the body, and a short line of work or of leaving items needs no count', () => {
    const { spots, labels } = layItems([line('in work', '', 2, 2), line('leaving', 'done', 2, 0)], bodies, ports);
    const work = spots.filter(s => s.place === 'in work');
    expect(work).toHaveLength(2);
    expect(work.every(s => s.x > body.x && s.x < body.x + body.w && s.y > body.y && s.y < body.y + body.h)).toBe(true);
    expect(labels).toEqual([]);
  });

  test('a line whose part or port is not on the board is skipped', () => {
    expect(layItems([line('queued', 'nowhere', 2, 4), { ...line('in work', '', 1, 1), part: 9 }], bodies, ports).spots).toEqual([]);
  });

  test('a count beside a port is written on the baseline of the port name, over the end of its row nearest the port and clear of the wire and its items', () => {
    const { spots, labels } = layItems([line('queued', 'in', 3, 4), line('held', 'done', 2, 0)], bodies, ports);
    for (const label of labels) {
      const row = spots.filter(s => s.port === (label.align === 'right' ? 'in' : 'done'));
      expect(label.lifted).toBe(true);
      expect(label.y).toBe(86 - PORT_NAME.lift);
      // The plate under the count stops above the items riding the wire.
      expect(label.y + PORT_NAME.descent).toBeLessThanOrEqual(86 - ITEM.size / 2);
      if (label.align === 'right') expect(label.x).toBe(Math.max(...row.map(s => s.x)) + ITEM.size / 2);
      else expect(label.x).toBe(Math.min(...row.map(s => s.x)) - ITEM.size / 2);
    }
    const named = layItems([line('queued', 'in', 1, 4)], bodies, [{ ...ports[0]!, label: 70 }]).labels[0]!;
    expect(named.y).toBe(70);
  });

  test('a full line and its count fit the room a tile keeps beside its port, past the turn of a wire, and the count moves past the port name while that shows', () => {
    expect(ITEM.lead + ITEM.max * (ITEM.size + ITEM.gap)).toBeLessThanOrEqual(ROOM.side);
    // A wire turns `WIRE.stub` out from a port: the items and the plate of a count start past it.
    expect(ITEM.lead - ITEM.size / 2 - PORT_NAME.pad / 2).toBeGreaterThan(WIRE.stub);
    const out = ports[1]!;
    const { spots, labels } = layItems([line('held', 'done', 120, 0)], bodies, ports);
    for (const s of spots) expect(s.x + ITEM.size / 2 - out.x).toBeLessThanOrEqual(ROOM.side);
    const count = labels[0]!;
    expect(count.text).toBe('120 for you');
    expect(count.x + ITEM.char * count.text.length - out.x).toBeLessThanOrEqual(ROOM.side);
    const shown = layItems([line('held', 'done', 2, 0)], bodies, ports, (part, port) => part === 1 && port === 'done').labels[0]!;
    expect(shown.x).toBeGreaterThanOrEqual(out.x + PORT_NAME.gap + PORT_NAME.char * 'done'.length + PORT_NAME.pad);
  });
});

describe('a line at the edge of what the canvas shows', () => {
  const [into, out] = [ports[0]!, ports[1]!];
  /** True when every item, bar and count of `laid` lies inside `shown`. */
  const inside = (laid: Laid, shown: Span) => {
    for (const s of laid.spots) expect([s.x - ITEM.size / 2 >= shown.left, s.x + ITEM.size / 2 <= shown.right]).toEqual([true, true]);
    for (const l of laid.labels) {
      const plate = plateSpan(l.x, l.align, l.text.length);
      expect([l.text, plate.left >= shown.left, plate.right <= shown.right]).toEqual([l.text, true, true]);
      if (l.bar) expect([l.bar.x - 1 >= shown.left, l.bar.x + 1 <= shown.right]).toEqual([true, true]);
    }
  };

  test('a full queue draws only the items that fit, closes them with its bar and keeps its count inside', () => {
    const shown = { left: into.x - 60, right: Infinity };
    const laid = layItems([line('queued', 'in', 20, 20)], bodies, ports, undefined, shown);
    expect(laid.spots.length).toBeGreaterThan(0);
    expect(laid.spots.length).toBeLessThan(ITEM.max);
    expect(laid.spots.map(s => s.id)).toEqual(layItems([line('queued', 'in', 20, 20)], bodies, ports).spots.slice(0, laid.spots.length).map(s => s.id));
    expect(laid.labels.map(l => [l.text, l.tone, l.bar !== null])).toEqual([['20/20 full', 'waiting', true]]);
    inside(laid, shown);
  });

  test('items waiting at an output stop short of the edge, and a cut line of leaving items says how many it holds', () => {
    const shown = { left: -Infinity, right: out.x + 40 };
    const held = layItems([line('held', 'done', 12, 0)], bodies, ports, undefined, shown);
    expect(held.spots.length).toBeLessThan(ITEM.max);
    expect(held.labels.map(l => l.text)).toEqual(['12 for you']);
    inside(held, shown);
    expect(layItems([line('leaving', 'done', 3, 0)], bodies, ports).labels).toEqual([]);
    const leaving = layItems([line('leaving', 'done', 3, 0)], bodies, ports, undefined, shown);
    expect(leaving.labels.map(l => l.text)).toEqual(['3']);
    inside(leaving, shown);
  });

  test("while the port's name shows, a count with no room outside goes over the body, clear of the name", () => {
    const named = () => true;
    // The name fits outside: the count goes over the body, just past the port.
    const wide = { left: into.x - 40, right: Infinity };
    const [first] = layItems([line('queued', 'in', 3, 4)], bodies, ports, named, wide).labels;
    expect([first!.align, first!.x]).toEqual(['left', into.x + PORT_NAME.gap]);
    // The name is written over the body: the count goes past it.
    const tight = { left: into.x - 10, right: Infinity };
    const [second] = layItems([line('queued', 'in', 3, 4)], bodies, ports, named, tight).labels;
    const name = plateSpan(into.x + PORT_NAME.gap, 'left', 'in'.length);
    expect(second!.align).toBe('left');
    expect(plateSpan(second!.x, second!.align, second!.text.length).left).toBeGreaterThanOrEqual(name.right);
    for (const shown of [wide, tight]) inside(layItems([line('queued', 'in', 3, 4)], bodies, ports, named, shown), shown);
  });

  test('a line whose port is itself past the edge is laid as if there were none', () => {
    const lines = [line('queued', 'in', 20, 20), line('held', 'done', 12, 0)];
    expect(layItems(lines, bodies, ports, undefined, { left: into.x + 20, right: out.x - 20 })).toEqual(layItems(lines, bodies, ports));
  });
});

describe('a count beside a port keeps clear of the wires', () => {
  const rowOf = (kind: string) => [...RULES.parts.values()].find(row => row.kind === kind)!;
  /** A row of three, 96 px apart, wired worker to review to merge. */
  const floor = [
    { id: 1, kind: 'worker cheap', x: -384, y: 0 },
    { id: 2, kind: 'review', x: -96, y: 0 },
    { id: 3, kind: 'merge', x: 192, y: 0 },
  ];
  const bodies = new Map<number, Rect>(floor.map(p => [p.id, { x: p.x, y: p.y, w: PART.w, h: PART.h }]));
  const ports: PlacedPort[] = floor.flatMap(p => portPoints(p, rowOf(p.kind).ports).map(port => ({ part: p.id, ...port })));
  const at = (part: number, dir: 'in' | 'out', name: string) => ports.find(p => p.part === part && p.dir === dir && p.name === name)!;
  const wires = [route(at(1, 'out', 'done'), at(2, 'in', 'in'), [...bodies.values()]), route(at(2, 'out', 'done'), at(3, 'in', 'in'), [...bodies.values()])];
  /** The box the arrowhead at the end of a path covers. */
  const head = (path: readonly Point[]): Rect => {
    const tip = path.at(-1)!;
    return { x: tip.x - ARROW.len, y: tip.y - ARROW.half, w: ARROW.len, h: 2 * ARROW.half };
  };
  const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  const items = (n: number) => Array.from({ length: Math.min(n, ITEM.max) }, (_, i) => ({ id: i + 1, type: 'change' as const }));
  const held = (port: string, count: number): LineReading => ({ part: 2, port, place: 'held', count, size: 0, items: items(count) });
  const queued: LineReading = { part: 2, port: 'in', place: 'queued', count: 4, size: 4, items: items(4) };

  /** Every count's box keeps `ITEM.clear` from every wire and covers no arrowhead and no tile but, where given, its own. */
  const clear = (labels: readonly Label[], own?: number) => {
    for (const label of labels) {
      const box = countBox(label);
      for (const path of wires) expect([label.text, boxToPath(box, path) >= ITEM.clear, overlaps(box, head(path))]).toEqual([label.text, true, false]);
      for (const [id, body] of bodies) if (id !== own) expect([label.text, overlaps(box, body)]).toEqual([label.text, false]);
    }
  };

  test('the arrowhead spreads no further from its wire than the room a count keeps', () => {
    expect(ITEM.clear).toBeGreaterThanOrEqual(ARROW.half);
  });

  test('a change that failed review and waits for the player is counted clear of the wire to merge and its arrow, between the two tiles', () => {
    // Over its line, the count would sit on the wire from review's `done` as it turns down into merge.
    expect(boxToPath(countBox(layItems([held('failed', 1)], bodies, ports).labels[0]!), wires[1]!)).toBeLessThan(ITEM.clear);
    const { labels } = layItems([held('failed', 1)], bodies, ports, undefined, undefined, wires);
    expect(labels.map(l => l.text)).toEqual(['1 for you']);
    clear(labels);
    const box = countBox(labels[0]!);
    expect(box.x).toBeGreaterThanOrEqual(-96 + PART.w);
    expect(box.x + box.w).toBeLessThanOrEqual(192);
  });

  test("a queue's count at review is clear of the wire that comes down into it from the worker", () => {
    const { labels } = layItems([queued], bodies, ports, undefined, undefined, wires);
    expect(labels.map(l => l.text)).toEqual(['4/4 full']);
    clear(labels);
    const box = countBox(labels[0]!);
    expect(box.x).toBeGreaterThanOrEqual(-384 + PART.w);
    expect(box.x + box.w).toBeLessThanOrEqual(-96);
  });

  test('counts at two outputs next to each other keep clear of each other and of the wires, whichever is read first', () => {
    for (const lines of [[held('failed', 1), held('gave up', 2)], [held('gave up', 2), held('failed', 1)]]) {
      const { labels } = layItems([...lines, queued], bodies, ports, undefined, undefined, wires);
      expect(labels).toHaveLength(3);
      clear(labels);
      const boxes = labels.map(countBox);
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach(b => expect(overlaps(a, b)).toBe(false)));
    }
  });

  test("while review's port names show, its counts keep clear of the wires, the other tiles and the names, over review's body where nothing else has room", () => {
    const named = (part: number) => part === 2;
    const { labels } = layItems([held('failed', 1), held('gave up', 2), queued], bodies, ports, named, undefined, wires);
    clear(labels, 2);
    const names = ports.filter(p => p.part === 2).map(p => {
      const x = p.x + (p.dir === 'out' ? PORT_NAME.gap : -PORT_NAME.gap);
      const plate = plateSpan(x, p.dir === 'out' ? 'left' : 'right', p.name.length);
      return { x: plate.left, y: p.label! - PORT_NAME.ascent, w: plate.right - plate.left, h: PORT_NAME.ascent + PORT_NAME.descent };
    });
    for (const label of labels) for (const name of names) expect([label.text, overlaps(countBox(label), name)]).toEqual([label.text, false]);
  });

  test('with no wire near, a count is written over its line, at the end of the row nearest the port', () => {
    const { labels } = layItems([held('failed', 1), queued], bodies, ports);
    const lead = ITEM.lead - ITEM.size / 2;
    expect(labels.map(l => [l.text, l.x, l.y])).toEqual([
      ['1 for you', at(2, 'out', 'failed').x + lead, at(2, 'out', 'failed').label!],
      ['4/4 full', at(2, 'in', 'in').x - lead, at(2, 'in', 'in').label!],
    ]);
  });
});

describe('pointing at an item', () => {
  const { spots } = layItems([line('held', 'done', 3, 0)], bodies, ports);

  test('the nearest glyph within reach is the one picked, and none beyond it', () => {
    const at = spots[1]!;
    expect(itemAt(spots, { x: at.x + 1, y: at.y - 2 }, ITEM.reach)?.id).toBe(at.id);
    expect(itemAt(spots, { x: at.x, y: at.y + 60 }, ITEM.reach)).toBeNull();
    expect(itemAt([], { x: 0, y: 0 }, ITEM.reach)).toBeNull();
  });
});

describe('describing an item', () => {
  const name = (part: number) => `merge ${part}`;
  const held = [
    { key: 'type', value: 'change' },
    { key: 'number', value: 14 },
    { key: 'place', value: 'held' },
    { key: 'part', value: 2 },
    { key: 'port', value: 'failed' },
    { key: 'attempt', value: 2 },
    { key: 'merged', value: 'no' },
  ];

  test('the title, the place in words and every other reading as a fact', () => {
    expect(describeItem(held, name)).toEqual({
      title: 'Change 14',
      where: 'Waiting for you at merge 2, failed',
      facts: [
        { key: 'attempt', value: 2 },
        { key: 'merged', value: 'no' },
      ],
    });
  });

  test('every place has words, and readings that do not say what and where describe nothing', () => {
    for (const place of ['queued', 'in work', 'leaving', 'held']) {
      expect(describeItem(held.map(r => (r.key === 'place' ? { ...r, value: place } : r)), name)?.where).toContain('merge 2');
    }
    expect(describeItem([], name)).toBeNull();
    expect(describeItem(held.map(r => (r.key === 'place' ? { ...r, value: 'lost' } : r)), name)).toBeNull();
  });
});

describe('items on a wire', () => {
  const sent = (item: number, wire = 1) => ({ item, type: 'ticket' as const, wire });

  test('a flight runs from the output to the input and lands after its time', () => {
    const flights = new Flights();
    flights.launch([sent(1)], 1000);
    expect(flights.active(1000)[0]!.progress).toBe(0);
    expect(flights.active(1000 + FLIGHT.ms / 2)[0]!.progress).toBe(0.5);
    expect(flights.active(1000 + FLIGHT.ms)).toEqual([]);
  });

  test('an item flies once at a time, from its newest arrival', () => {
    const flights = new Flights();
    flights.launch([sent(1, 1)], 0);
    flights.launch([sent(1, 2)], 100);
    const now = flights.active(150);
    expect(now).toHaveLength(1);
    expect(now[0]!.wire).toBe(2);
  });

  test('past its cap the oldest flights are dropped', () => {
    const flights = new Flights();
    flights.launch(Array.from({ length: FLIGHT.max + 5 }, (_, i) => sent(i)), 0);
    const now = flights.active(1);
    expect(now).toHaveLength(FLIGHT.max);
    expect(now[0]!.item).toBe(5);
  });
});

describe('along a path and framing parts', () => {
  const path = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];

  test('a fraction of the way is measured by length, round corners', () => {
    expect(pointAlong(path, 0)).toEqual({ x: 0, y: 0 });
    expect(pointAlong(path, 0.25)).toEqual({ x: 50, y: 0 });
    expect(pointAlong(path, 0.75)).toEqual({ x: 100, y: 50 });
    expect(pointAlong(path, 2)).toEqual({ x: 100, y: 100 });
  });

  test('a frame centres what fits, never magnifies past 1:1, and never shrinks board text under its least size', () => {
    const small = fitView([{ x: 0, y: 0, w: 100, h: 100 }], 800, 600, 16);
    expect(small.k).toBe(1);
    expect((50 - small.x) * small.k).toBe(400);
    expect((50 - small.y) * small.k).toBe(300);
    const wide = fitView([{ x: 0, y: 0, w: 800, h: 100 }], 400, 600, 16);
    expect(wide.k).toBe(MIN_ZOOM);
    expect(TEXT.world * wide.k).toBeGreaterThanOrEqual(TEXT.screen);
    expect((50 - wide.y) * wide.k).toBe(300);
  });

  test('zooming out stops where the smallest board text is its least size on screen', () => {
    let view = { x: 0, y: 0, k: 1 };
    for (let i = 0; i < 20; i++) view = zoomAt(view, { x: 400, y: 300 }, 0.5);
    expect(view.k).toBe(MIN_ZOOM);
    expect(TEXT.world * view.k).toBeGreaterThanOrEqual(TEXT.screen);
  });
});
