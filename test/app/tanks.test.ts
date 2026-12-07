import { describe, expect, test } from 'bun:test';
import { PART, type Rect } from '../../src/app/geometry';
import { tokens } from '../../src/app/format';
import { ITEM, describeItem, gaugeOf, gaveUp, layItems, type PlacedPort } from '../../src/app/items';
import { written } from '../../src/app/money';
import { describeGaveUp, describeWaiting } from '../../src/app/queue';
import { FUND, fundAmount, levelOf, share } from '../../src/app/tank';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { itemReadings, itemTankReading, lineReadings, partTankReading, readings, waitingReadings, type LineReading } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';

function started(name: string, minutes: number): Run {
  const run = openRun(new Run(RULES, 1));
  for (const command of LAYOUTS.find(l => l.name === name)!.inputs) run.submit(command);
  for (let i = 0; i < minutes; i++) run.step();
  return run;
}

const name = (part: number) => `worker cheap ${part}`;

describe('tanks as readings', () => {
  test('a part reads its tank against the setting that sizes it, and a part with no such setting reads none', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'unit tests', x: 300, y: 0 });
    run.submit({ type: 'set', id: 1, setting: 'tank', value: 100 });
    expect(partTankReading(run.world, 1)).toEqual({ level: 0, size: 100 });
    run.step();
    expect(partTankReading(run.world, 1)).toEqual({ level: 100, size: 100 });
    run.submit({ type: 'set', id: 1, setting: 'tank', value: 50 });
    run.step();
    expect(partTankReading(run.world, 1)).toEqual({ level: 50, size: 50 });
    expect(partTankReading(run.world, 2)).toBeNull();
    expect(partTankReading(run.world, 99)).toBeNull();
  });

  test('an item in work in a wired loop reads a tank that is never over its size', () => {
    const run = openRun(new Run(RULES, 1));
    for (const command of LAYOUTS.find(l => l.name === 'loop')!.inputs) run.submit(command);
    let id = 0;
    for (let i = 0; i < 600 && id === 0; i++) {
      run.step();
      id = lineReadings(run.world, 1).find(l => l.part === 2 && l.place === 'in work')?.items[0]?.id ?? 0;
    }
    expect(id).toBeGreaterThan(0);
    const tank = itemTankReading(run.world, id)!;
    expect(tank).not.toBeNull();
    expect(tank.level).toBeGreaterThanOrEqual(0);
    expect(tank.level).toBeLessThanOrEqual(tank.size);
    const read = itemReadings(run.world, id);
    expect(read.find(r => r.key === 'tank')?.value).toBe(tank.level);
    expect(read.find(r => r.key === 'tank size')?.value).toBe(tank.size);
    expect(itemTankReading(run.world, 99999)).toBeNull();
  });

  test('an item no part has filled reads no tank', () => {
    const run = started('unwired', 1440);
    const id = lineReadings(run.world, 1)[0]!.items[0]!.id;
    expect(itemTankReading(run.world, id)).toBeNull();
    expect(itemReadings(run.world, id).some(r => r.key === 'tank')).toBe(false);
  });

  test('funding the root tank is an input: it raises the tank, lowers the balance, and survives a save', () => {
    const run = openRun(new Run(RULES, 1));
    const before = readings(run.world);
    expect(run.submit({ type: 'fund', tank: 'root', amount: 1000 })).toBe(true);
    const after = readings(run.world);
    expect(levelOf(after, 'root tank')).toBe(levelOf(before, 'root tank')! + 1000);
    expect(levelOf(after, 'balance')).toBe(levelOf(before, 'balance')! - 1000);
    for (let i = 0; i < 60; i++) run.step();
    const again = restore(RULES, parseSave(JSON.stringify(run.save()))!);
    expect(again?.digest).toBe(run.digest);
    expect(levelOf(readings(again!.world), 'root tank')).toBe(levelOf(readings(run.world), 'root tank'));
  });
});

describe('an item that gave up', () => {
  // Small tanks run dry on hard tickets: a change leaves the worker by `gave up` and the player holds it.
  const run = started('loop-strict-small-tanks', 3 * 1440);
  const lines = lineReadings(run.world, 100);
  const gave = lines.find(l => l.port === 'gave up' && l.part === 3)!;

  test('a held line at the `gave up` port is told apart from other held lines and from queues', () => {
    expect(gave).toBeDefined();
    expect(gaveUp(gave)).toBe(true);
    const others = lines.filter(l => l !== gave && l.port !== 'gave up');
    expect(others.length).toBeGreaterThan(0);
    expect(others.some(l => gaveUp(l))).toBe(false);
    expect(gaveUp({ place: 'queued', port: 'gave up' })).toBe(false);
    expect(gaveUp({ place: 'leaving', port: 'gave up' })).toBe(true);
  });

  test('the queue row for it says so, and a row of merged work does not', () => {
    const rows = waitingReadings(run.world);
    const row = rows.find(r => r.place === 'held' && r.port === 'gave up' && r.part === 3)!;
    expect(row).toBeDefined();
    expect(describeWaiting(row, name)).toMatchObject({ gaveUp: true, where: 'worker cheap 3, gave up' });
    const done = rows.find(r => r.port === 'done')!;
    expect(describeWaiting(done, name).gaveUp).toBe(false);
    expect(describeGaveUp({ ...row, ids: [12] }, [12], name)).toBe('Change 12 gave up at worker cheap 3.');
    expect(describeGaveUp(row, [4, 9, 11], name)).toBe('3 changes gave up at worker cheap 3.');
  });

  test('its tank reads empty against the worker tank that ran dry, in words and in the gauge', () => {
    const id = gave.items[0]!.id;
    const read = itemReadings(run.world, id);
    expect(read.find(r => r.key === 'tank')?.value).toBe(0);
    expect(read.find(r => r.key === 'tank size')?.value).toBe(15);
    const note = describeItem(read, name)!;
    expect(note.where).toBe('Gave up at worker cheap 3, waiting for you');
    expect(note.facts.find(f => f.key === 'tank')?.value).toBe('0 of 15 tokens');
    expect(note.facts.some(f => f.key === 'tank size')).toBe(false);
    for (const hidden of ['correctness', 'fit', 'operability', 'maintainability', 'difficulty', 'need', 'report']) {
      expect(read.some(r => r.key === hidden)).toBe(false);
    }
    expect(gaugeOf({ place: 'held', port: 'gave up' }, itemTankReading(run.world, id))).toBe(0);
  });
});

describe('gauges and marks on the board', () => {
  test('an item gets a gauge only while its tank is its own: held work that did not give up has none', () => {
    const tank = { level: 3, size: 12 };
    expect(gaugeOf({ place: 'in work', port: '' }, tank)).toBe(0.25);
    expect(gaugeOf({ place: 'queued', port: 'in' }, { level: 20, size: 12 })).toBe(1);
    expect(gaugeOf({ place: 'leaving', port: 'done' }, tank)).toBe(0.25);
    expect(gaugeOf({ place: 'held', port: 'done' }, tank)).toBeNull();
    expect(gaugeOf({ place: 'held', port: 'gave up' }, { level: 0, size: 12 })).toBe(0);
    expect(gaugeOf({ place: 'in work', port: '' }, null)).toBeNull();
    expect(share(5, 0)).toBe(0);
    expect(share(-1, 10)).toBe(0);
    expect(share(30, 10)).toBe(1);
  });

  const body: Rect = { x: 100, y: 50, w: PART.w, h: PART.h };
  const bodies = new Map([[1, body]]);
  const ports: PlacedPort[] = [
    { part: 1, name: 'done', dir: 'out', x: 100 + PART.w, y: 70 },
    { part: 1, name: 'gave up', dir: 'out', x: 100 + PART.w, y: 90 },
  ];
  const line = (place: LineReading['place'], port: string, count: number): LineReading => ({
    part: 1,
    port,
    place,
    count,
    size: 0,
    items: Array.from({ length: Math.min(count, ITEM.max) }, (_, i) => ({ id: i + 1, type: 'change' as const })),
  });

  test('a line of items that gave up is counted in red, and one held for the player says so', () => {
    const { labels } = layItems([line('held', 'gave up', 3), line('leaving', 'gave up', 2), line('held', 'done', 4)], bodies, ports);
    expect(labels.map(l => [l.text, l.tone])).toEqual([
      ['3 gave up', 'failed'],
      ['2 gave up', 'failed'],
      ['4 for you', 'waiting'],
    ]);
  });
});

describe('the words of tokens', () => {
  test('a number of tokens carries its unit, and the tank readings are written with it', () => {
    expect(tokens(0)).toBe('0 tokens');
    expect(tokens(1)).toBe('1 token');
    expect(tokens(4200)).toBe('4,200 tokens');
    expect(written({ key: 'root tank', value: 4800 })).toBe('4,800 tokens');
    expect(written({ key: 'reserve tank', value: 1 })).toBe('1 token');
    expect(written({ key: 'part and item tanks', value: 0 })).toBe('0 tokens');
    expect(written({ key: 'tank spend', value: 120 })).toBe('120 tokens');
    expect(written({ key: 'gave up', value: 3 })).toBe('3');
  });

  test('a funding amount is held to whole steps the balance covers, and to nothing otherwise', () => {
    expect(FUND.amount % FUND.step).toBe(0);
    expect(fundAmount(1050, 40000)).toBe(1000);
    expect(fundAmount(1000, 250)).toBe(200);
    expect(fundAmount(99, 40000)).toBe(0);
    expect(fundAmount(1000, 99)).toBe(0);
    expect(fundAmount(1000, 0)).toBe(0);
    expect(fundAmount(1000, -500)).toBe(0);
    expect(fundAmount(1000, null)).toBe(0);
    expect(fundAmount(NaN, 40000)).toBe(0);
    expect(fundAmount(Infinity, 40000)).toBe(0);
    expect(fundAmount(-300, 40000)).toBe(0);
  });
});
