import { describe, expect, test } from 'bun:test';
import { CELL, KIND, MARGIN, PART, ROOM, TEXT, bodyGap, covering, crowding, dragStop, inward, kindSize, nameSpots, partAt, partRoom, PORT_NAME, plateSpan, reveal, roomRect, shownSpan, snap, squeezed, type Inset, type Point, type Room, type Span, type View } from '../../src/app/geometry';
import { passPorts, type PortRow } from '../../src/engine/part';
import { onGrid } from '../../src/app/setting';
import { RULES } from '../../src/engine/catalog';

const NO_COVER: Inset = { left: 0, top: 0, right: 0, bottom: 0 };

describe('placing', () => {
  test('a snapped position is never negative zero', () => {
    expect(Object.is(snap(-3), 0)).toBe(true);
    expect(snap(40)).toBe(48);
  });

  test('the part drawn last is the one under a shared point', () => {
    const parts = [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 24, y: 24 },
    ];
    expect(partAt(parts, { x: 30, y: 30 })).toBe(2);
    expect(partAt(parts, { x: 5, y: 5 })).toBe(1);
    expect(partAt(parts, { x: PART.w + 30, y: 5 })).toBeNull();
  });
});

describe('revealing', () => {
  const view = { x: 0, y: 0, k: 1 };
  const rect = { x: 0, y: 0, w: PART.w, h: PART.h };

  test('a part already in sight leaves the view alone', () => {
    expect(reveal(view, { ...rect, x: 100, y: 100 }, 800, 600, NO_COVER, 24)).toEqual(view);
  });

  test('a part off to the right pans the least that clears the margin', () => {
    const moved = reveal(view, { ...rect, x: 1000, y: 100 }, 800, 600, NO_COVER, 24);
    expect(moved.x).toBe(1000 + PART.w - (800 - 24));
    expect(moved.y).toBe(0);
  });

  test('a part under a panel is brought clear of it', () => {
    const moved = reveal(view, { ...rect, x: 600, y: 100 }, 800, 600, { ...NO_COVER, right: 250 }, 24);
    expect(moved.x + (800 - 250 - 24)).toBe(600 + PART.w);
  });

  test('a part larger than what is visible lines up with the near edge', () => {
    const moved = reveal({ x: 50, y: 0, k: 1 }, rect, 100, 600, NO_COVER, 24);
    expect(moved.x).toBe(0 - 24);
  });
});

describe('settings on a grid', () => {
  const setting = { name: 'quality', min: 0, max: 1, step: 0.05, value: 1 };

  test('a typed value lands on the grid without float residue and inside the range', () => {
    expect(onGrid(setting, 0.31)).toBe(0.3);
    expect(onGrid(setting, 0.15)).toBe(0.15);
    expect(onGrid(setting, 7)).toBe(1);
    expect(onGrid(setting, -2)).toBe(0);
  });
});

describe('the gap between bodies', () => {
  test('is the clear distance along an axis, and the corner distance on a diagonal', () => {
    expect(bodyGap({ x: 0, y: 0 }, { x: PART.w + 2 * CELL, y: 0 })).toBe(2 * CELL);
    expect(bodyGap({ x: 0, y: 0 }, { x: PART.w + 3 * CELL, y: PART.h + 4 * CELL })).toBe(5 * CELL);
  });

  test('is zero for bodies that touch or overlap', () => {
    expect(bodyGap({ x: 0, y: 0 }, { x: PART.w, y: 0 })).toBe(0);
    expect(bodyGap({ x: 0, y: 0 }, { x: 24, y: 24 })).toBe(0);
  });
});

describe('a place another tile covers', () => {
  const placed = [{ id: 1, x: 0, y: 0 }];

  test('a body that overlaps by any cell is taken, however it lines up', () => {
    expect(covering(placed, { x: 0, y: 0 })).toBe(1);
    expect(covering(placed, { x: PART.w - CELL, y: PART.h - CELL })).toBe(1);
    expect(covering(placed, { x: CELL, y: -(PART.h - CELL) })).toBe(1);
  });

  test('bodies that only touch along an edge or a corner are free', () => {
    expect(covering(placed, { x: PART.w, y: 0 })).toBeNull();
    expect(covering(placed, { x: 0, y: PART.h })).toBeNull();
    expect(covering(placed, { x: -PART.w, y: -PART.h })).toBeNull();
  });

  test('a part being moved does not cover itself, and every other part still does', () => {
    const two = [...placed, { id: 2, x: 400, y: 0 }];
    expect(covering(two, { x: CELL, y: 0 }, 1)).toBeNull();
    expect(covering(two, { x: 400 - CELL, y: 0 }, 1)).toBe(2);
    expect(covering([], { x: 0, y: 0 })).toBeNull();
  });
});

describe('the room a tile keeps from every other', () => {
  const placed = [{ id: 1, x: 0, y: 0 }];

  test('a body that overlaps another, touches it, or comes nearer than the room side by side and stacked at once, crowds it, wired or not', () => {
    const near = [
      { x: 0, y: 0 },
      { x: PART.w, y: 0 },
      { x: 0, y: PART.h },
      { x: -PART.w, y: -PART.h },
      { x: PART.w + CELL, y: 0 },
      { x: PART.w + ROOM.stacked, y: 0 },
      { x: PART.w + ROOM.side - 1, y: 0 },
      { x: -PART.w - ROOM.side + 1, y: CELL },
      { x: 0, y: PART.h + ROOM.stacked - 1 },
      { x: 0, y: -PART.h - ROOM.stacked + 1 },
      { x: PART.w + ROOM.side - 1, y: PART.h + ROOM.stacked - 1 },
    ];
    for (const at of near) expect([at, crowding(placed, at)]).toEqual([at, 1]);
  });

  test('a body the whole room away along either axis keeps it, and a part being moved never crowds itself', () => {
    expect(crowding(placed, { x: PART.w + ROOM.side, y: 0 })).toBeNull();
    expect(crowding(placed, { x: -PART.w - ROOM.side, y: CELL })).toBeNull();
    expect(crowding(placed, { x: 0, y: PART.h + ROOM.stacked })).toBeNull();
    expect(crowding(placed, { x: CELL, y: -PART.h - ROOM.stacked })).toBeNull();
    expect(crowding(placed, { x: PART.w + ROOM.side, y: PART.h + CELL })).toBeNull();
    expect(crowding(placed, { x: CELL, y: 0 }, 1)).toBeNull();
  });

  test('of several tiles, the one inside the room is named', () => {
    const two = [...placed, { id: 2, x: 2 * PART.w + 2 * ROOM.side - CELL, y: 0 }];
    expect(crowding(two, { x: PART.w + ROOM.side, y: 0 })).toBe(2);
    expect(crowding(two, { x: PART.w + ROOM.side, y: PART.h + ROOM.stacked })).toBeNull();
  });
});

describe('the room a part keeps inside the canvas', () => {
  test('a side with any port keeps the edge room for its stubs, a side with none keeps nothing, and a part with ports keeps a lane above and below', () => {
    const ports: PortRow[] = [
      { name: 'in', dir: 'in', carries: 'change', queue: 2 },
      { name: 'hold', dir: 'in', carries: 'signal', queue: 1 },
    ];
    expect(partRoom(ports)).toEqual({ left: MARGIN.edge, right: 0, top: MARGIN.lane, bottom: MARGIN.lane });
    expect(partRoom([{ name: 'alert', dir: 'out', carries: 'signal' }])).toEqual({ left: 0, right: MARGIN.edge, top: MARGIN.lane, bottom: MARGIN.lane });
    expect(partRoom([])).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
  });

  test('a port name adds no room, however long, since names show only on demand and are written over the body at the edge', () => {
    const ports: PortRow[] = [{ name: 'outage minutes today', dir: 'out', carries: 'signal' }];
    expect(partRoom(ports).right).toBe(MARGIN.edge);
    expect(PORT_NAME.gap + PORT_NAME.char * 'outage minutes today'.length).toBeGreaterThan(MARGIN.edge);
  });
});

describe('the name on a tile', () => {
  test('every part on offer is named in full on its tile, at no less than the least board text', () => {
    for (const row of RULES.parts.values()) {
      if (row.scripted) continue;
      const size = kindSize(row.kind);
      expect([row.kind, size >= TEXT.world]).toEqual([row.kind, true]);
      expect([row.kind, row.kind.length * size * KIND.char <= PART.w - KIND.left - KIND.pad]).toEqual([row.kind, true]);
    }
  });

  test('a short name keeps the largest size, and a longer one steps down only as far as it must', () => {
    expect(kindSize('deploy')).toBe(KIND.sizes[0]);
    expect(kindSize('feedback collector')).toBeLessThan(KIND.sizes[0]);
  });
});

describe('a part placed at the edge of what the canvas shows', () => {
  const ports = passPorts('change', 4, true);
  const room = partRoom(ports);
  const view = { x: -100, y: -50, k: 1 };
  /** The plate under every port name of a body at `at`, written inside `shown`. */
  const plates = (at: Point, shown: Span) => nameSpots(at, ports, shown).map(n => plateSpan(n.x, n.align, n.name.length));

  test('lands far enough in, by whole cells, that its room is on the canvas, and every port name is written on it', () => {
    for (const at of [{ x: -100, y: 0 }, { x: 800 - 100 - PART.w, y: 0 }]) {
      const landed = inward(at, room, view, 800, 600, NO_COVER);
      expect(Math.abs(landed.x - at.x) % CELL).toBe(0);
      expect(landed.x).not.toBe(at.x);
      expect(landed.x - room.left).toBeGreaterThanOrEqual(view.x);
      expect(landed.x + PART.w + room.right).toBeLessThanOrEqual(view.x + 800);
      for (const plate of plates(landed, shownSpan(view, 800, NO_COVER))) {
        expect(plate.left).toBeGreaterThanOrEqual(view.x);
        expect(plate.right).toBeLessThanOrEqual(view.x + 800);
      }
    }
  });

  test('keeps clear of a panel over the canvas, and stays where it is when its room already shows', () => {
    const cover = { ...NO_COVER, left: 120 };
    const landed = inward({ x: -100, y: 0 }, room, view, 800, 600, cover);
    expect(landed.x - room.left).toBeGreaterThanOrEqual(view.x + 120);
    for (const plate of plates(landed, shownSpan(view, 800, cover))) expect(plate.left).toBeGreaterThanOrEqual(view.x + 120);
    expect(inward({ x: 200, y: 100 }, room, view, 800, 600, NO_COVER)).toEqual({ x: 200, y: 100 });
  });
});

describe('a port name at the edge of what the canvas shows', () => {
  const shown: Span = { left: 0, right: 1000 };
  const ports: PortRow[] = [
    { name: 'rework', dir: 'in', carries: 'change', queue: 2 },
    { name: 'outage minutes today', dir: 'out', carries: 'signal' },
  ];

  test("that would cross the edge is written over the body, on the board's side of its port, at the same height", () => {
    const right = { x: shown.right - PART.w - MARGIN.edge, y: 0 };
    const left = { x: shown.left + MARGIN.edge, y: 0 };
    const [, out] = nameSpots(right, ports, shown);
    const [into] = nameSpots(left, ports, shown);
    expect([out!.align, out!.x, out!.y]).toEqual(['right', right.x + PART.w - PORT_NAME.gap, nameSpots(right, ports)[1]!.y]);
    expect([into!.align, into!.x, into!.y]).toEqual(['left', left.x + PORT_NAME.gap, nameSpots(left, ports)[0]!.y]);
    for (const [at, spot] of [[right, out!], [left, into!]] as const) {
      const plate = plateSpan(spot.x, spot.align, spot.name.length);
      expect(plate.left).toBeGreaterThanOrEqual(at.x);
      expect(plate.right).toBeLessThanOrEqual(at.x + PART.w);
    }
  });

  test('with room outside the body it is written there, as with no edge', () => {
    const right = { x: shown.right - PART.w - MARGIN.edge, y: 0 };
    const left = { x: shown.left + MARGIN.edge, y: 0 };
    expect(nameSpots(right, ports, shown)[0]).toEqual(nameSpots(right, ports)[0]!);
    expect(nameSpots(left, ports, shown)[1]).toEqual(nameSpots(left, ports)[1]!);
    expect(nameSpots(right, ports)[0]!.align).toBe('right');
    expect(nameSpots(left, ports)[1]!.align).toBe('left');
  });
});

describe('a part the edge pulls in beside another tile', () => {
  // The home view of a 898 by 844 canvas, and a part that keeps 150 px inside it past its body's right edge.
  const view: View = { x: -449, y: -422, k: 1 };
  const room: Room = { left: 0, right: 150, top: MARGIN.lane, bottom: MARGIN.lane };
  const land = (at: Point) => inward(at, room, view, 898, 844, NO_COVER);
  const tile = { id: 1, x: -PART.w / 2, y: -288 };

  test('pointed with the room beside a tile and pulled in nearer it, the edge put it there', () => {
    for (const pointed of [{ x: tile.x + PART.w + ROOM.side, y: tile.y }, { x: tile.x + 2 * PART.w + 2 * ROOM.side, y: tile.y }]) {
      const landed = land(pointed);
      expect(crowding([tile], pointed)).toBeNull();
      expect(crowding([tile], landed)).toBe(1);
      expect(squeezed([tile], pointed, landed)).toBe(true);
    }
  });

  test('pointed too close already, or where the room shows, the aim put it there', () => {
    const close = { x: tile.x + PART.w + ROOM.side - 2 * CELL, y: tile.y };
    expect(land(close)).not.toEqual(close);
    expect(squeezed([tile], close, land(close))).toBe(false);
    const left = { ...tile, x: tile.x - PART.w - ROOM.side };
    const near = { x: left.x + PART.w + 2 * CELL, y: tile.y };
    expect(land(near)).toEqual(near);
    expect(crowding([left], near)).toBe(1);
    expect(squeezed([left], near, land(near))).toBe(false);
  });

  test('pulled in onto a spot that keeps its room, nothing is in the way', () => {
    const far = { ...tile, x: -432 };
    const pointed = { x: tile.x + PART.w + ROOM.side, y: tile.y };
    const landed = land(pointed);
    expect(landed).not.toEqual(pointed);
    expect(squeezed([far], pointed, landed)).toBe(false);
  });
});

describe('a part dragged toward the edge of what the canvas shows', () => {
  const room = partRoom([
    { name: 'in', dir: 'in', carries: 'change', queue: 2 },
    { name: 'done', dir: 'out', carries: 'change' },
  ]);
  const view: View = { x: -96, y: -48, k: 1 };
  const from = { x: 192, y: 192 };
  /** True when a body at `at`, its names, lines and wires, lies inside an 800 by 600 canvas, clear of `cover`. */
  const inside = (at: Point, cover: Inset = NO_COVER, seen: View = view) => {
    const rect = roomRect(at, room);
    return (
      rect.x >= seen.x + cover.left / seen.k &&
      rect.x + rect.w <= seen.x + (800 - cover.right) / seen.k &&
      rect.y >= seen.y + cover.top / seen.k &&
      rect.y + rect.h <= seen.y + (600 - cover.bottom) / seen.k
    );
  };
  const far = [
    { x: 2400, y: 0 },
    { x: -2400, y: 0 },
    { x: 0, y: -2400 },
    { x: 0, y: 2400 },
  ];

  test('stops at the last spot toward each edge where the room round its body still shows, by whole cells', () => {
    for (const out of far) {
      const to = { x: from.x + out.x, y: from.y + out.y };
      const stop = dragStop(from, to, room, view, 800, 600, NO_COVER);
      expect(inside(stop)).toBe(true);
      expect(inside({ x: stop.x + Math.sign(out.x) * CELL, y: stop.y + Math.sign(out.y) * CELL })).toBe(false);
      expect(Math.abs(stop.x - to.x) % CELL).toBe(0);
      expect(Math.abs(stop.y - to.y) % CELL).toBe(0);
      // Along the other axis it goes where it is dragged.
      if (out.x === 0) expect(stop.x).toBe(to.x);
      else expect(stop.y).toBe(to.y);
    }
  });

  test('goes where it is dragged while its room shows there', () => {
    expect(dragStop(from, { x: 240, y: 216 }, room, view, 800, 600, NO_COVER)).toEqual({ x: 240, y: 216 });
  });

  test('keeps its room clear of a panel over the canvas, and reaches the edge at any zoom', () => {
    const cover = { ...NO_COVER, right: 240 };
    const covered = dragStop({ x: 0, y: 192 }, { x: 2400, y: 192 }, room, view, 800, 600, cover);
    expect(inside(covered, cover)).toBe(true);
    expect(inside({ ...covered, x: covered.x + CELL }, cover)).toBe(false);
    const zoomed = { ...view, k: 0.5 };
    const wide = dragStop(from, { x: 4800, y: 192 }, room, zoomed, 800, 600, NO_COVER);
    expect(inside(wide, NO_COVER, zoomed)).toBe(true);
    expect(inside({ ...wide, x: wide.x + CELL }, NO_COVER, zoomed)).toBe(false);
    expect(wide.x).toBeGreaterThan(dragStop(from, { x: 4800, y: 192 }, room, view, 800, 600, NO_COVER).x);
  });

  test('a part that began past the edge moves only back toward the middle, and from there as any other', () => {
    const outside = { x: 1200, y: 192 };
    expect(inside(outside)).toBe(false);
    expect(dragStop(outside, { x: 960, y: 192 }, room, view, 800, 600, NO_COVER)).toEqual({ x: 960, y: 192 });
    expect(dragStop(outside, { x: 1440, y: 192 }, room, view, 800, 600, NO_COVER)).toEqual(outside);
    expect(dragStop(outside, from, room, view, 800, 600, NO_COVER)).toEqual(from);
    const left = { x: -2400, y: 192 };
    expect(dragStop(outside, left, room, view, 800, 600, NO_COVER)).toEqual(dragStop(from, left, room, view, 800, 600, NO_COVER));
  });

  test('in a canvas narrower than a body and its room, it keeps the left edge, as a part placed there does', () => {
    const narrow = 250;
    expect(PART.w + room.left + room.right).toBeGreaterThan(narrow);
    const start = inward({ x: 0, y: 192 }, room, view, narrow, 600, NO_COVER);
    for (const x of [2400, -2400]) {
      const to = { x, y: 192 };
      expect(dragStop(start, to, room, view, narrow, 600, NO_COVER)).toEqual(inward(to, room, view, narrow, 600, NO_COVER));
    }
  });
});
