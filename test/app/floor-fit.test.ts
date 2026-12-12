import { describe, expect, test } from 'bun:test';
import { PART, crowding, homeView, inward, nameSpots, partRoom, plateSpan, portPoints, shownSpan, type Inset, type Point, type Rect } from '../../src/app/geometry';
import { ITEM, layItems, type PlacedPort } from '../../src/app/items';
import { RULES } from '../../src/engine/catalog';
import type { PartRow } from '../../src/engine/part';
import type { LineReading } from '../../src/engine/readings';

const NO_COVER: Inset = { left: 0, top: 0, right: 0, bottom: 0 };
/** The board at 1440 by 900: the canvas between the two rails and under the top bar. */
const WIDTH = 898;
const HEIGHT = 844;
const view = homeView(WIDTH, HEIGHT);
const shown = shownSpan(view, WIDTH, NO_COVER);
const rowOf = (kind: string): PartRow => [...RULES.parts.values()].find(row => row.kind === kind)!;
/** Two rows of three, 96 px apart side by side and 72 px apart stacked. */
const floor = [
  { id: 1, kind: 'analytics', x: -384, y: -144 },
  { id: 2, kind: 'cost meter', x: -96, y: -144 },
  { id: 3, kind: 'monitoring', x: 192, y: -144 },
  { id: 4, kind: 'worker cheap', x: -384, y: 0 },
  { id: 5, kind: 'review', x: -96, y: 0 },
  { id: 6, kind: 'merge', x: 192, y: 0 },
];

describe('three tiles to a row on the opening view', () => {
  test('the home view of the board at 1440 by 900 shows world x -449 to 449', () => {
    expect(shown).toEqual({ left: -449, right: 449 });
  });

  test('each of the six lands where it is pointed, keeping its room from every tile placed before it', () => {
    floor.forEach((part, n) => {
      const at: Point = { x: part.x, y: part.y };
      expect([part.kind, inward(at, partRoom(rowOf(part.kind).ports), view, WIDTH, HEIGHT, NO_COVER)]).toEqual([part.kind, at]);
      expect([part.kind, crowding(floor.slice(0, n), at)]).toEqual([part.kind, null]);
    });
  });

  test('every port name of each of the six is written inside the board', () => {
    for (const part of floor) {
      for (const spot of nameSpots(part, rowOf(part.kind).ports, shown)) {
        const plate = plateSpan(spot.x, spot.align, spot.name.length);
        expect([part.kind, spot.name, plate.left >= shown.left && plate.right <= shown.right]).toEqual([part.kind, spot.name, true]);
      }
    }
  });

  test('full queues at the first tile of the second row and work waiting at the last keep every item and count inside the board', () => {
    const bodies = new Map<number, Rect>(floor.map(p => [p.id, { x: p.x, y: p.y, w: PART.w, h: PART.h }]));
    const ports: PlacedPort[] = floor.flatMap(p => portPoints(p, rowOf(p.kind).ports).map(port => ({ part: p.id, ...port })));
    const items = (n: number) => Array.from({ length: Math.min(n, ITEM.max) }, (_, i) => ({ id: i + 1, type: 'change' as const }));
    const worker = rowOf('worker cheap').ports.filter(port => port.dir === 'in' && port.carries !== 'signal');
    const lines: LineReading[] = [
      ...worker.map(port => ({ part: 4, port: port.name, place: 'queued' as const, count: 20, size: 20, items: items(20) })),
      ...rowOf('merge').ports.filter(port => port.dir === 'out').map(port => ({ part: 6, port: port.name, place: 'held' as const, count: 120, size: 0, items: items(120) })),
    ];
    for (const named of [false, true]) {
      const laid = layItems(lines, bodies, ports, () => named, shown);
      expect(new Set(laid.spots.map(s => s.port))).toEqual(new Set(lines.map(l => l.port)));
      expect(laid.labels).toHaveLength(lines.length);
      for (const s of laid.spots) expect([s.port, s.x - ITEM.size / 2 >= shown.left && s.x + ITEM.size / 2 <= shown.right]).toEqual([s.port, true]);
      for (const l of laid.labels) {
        const plate = plateSpan(l.x, l.align, l.text.length);
        expect([l.text, plate.left >= shown.left && plate.right <= shown.right]).toEqual([l.text, true]);
        if (l.bar) expect([l.text, l.bar.x - 1 >= shown.left]).toEqual([l.text, true]);
      }
    }
  });
});
