import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { BOTS } from '../../src/engine/bots';
import { LAYOUTS } from '../../src/engine/layouts';
import { dayOf, minuteOfDay, monthOf } from '../../src/engine/clock';
import { draw, drawKey } from '../../src/engine/draw';
import type { Command } from '../../src/engine/input';
import { EventLog } from '../../src/engine/log';
import { partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { box, fixtureRules, noise, sell, wind } from './fixture';

const place = (x: number): Command => ({ type: 'place', kind: 'box', x, y: 0 });
const sellFor = (amount: number): Command => ({ type: 'act', act: 'sell', args: { amount } });

/** A run that places a part at minute 100, sells at 300 and ends at 1000. */
function played(seed = 1, tweak: { x?: number; at?: number; amount?: number } = {}, rules = fixtureRules()): Run {
  const run = new Run(rules, seed);
  const script: [number, Command][] = [
    [tweak.at ?? 100, place(tweak.x ?? 5)],
    [300, sellFor(tweak.amount ?? 7)],
  ];
  for (const [t, command] of script.sort((a, b) => a[0] - b[0])) {
    while (run.world.t < t) run.step();
    expect(run.submit(command)).toBe(true);
  }
  while (run.world.t < 1000) run.step();
  return run;
}

const roundTrip = (run: Run) => restore(run.world.rules, parseSave(JSON.stringify(run.save()))!)!;

describe('replay', () => {
  test('the same seed and inputs give the same digest, and so does a replay from the saved text', () => {
    const a = played();
    expect(played().digest).toBe(a.digest);
    const again = roundTrip(a);
    expect(again.digest).toBe(a.digest);
    expect(again.world.t).toBe(1000);
    expect(again.world.money).toEqual(a.world.money);
    expect([...again.world.parts.values()]).toEqual([...a.world.parts.values()]);
    expect(again.world.log.events).toEqual(a.world.log.events);
  });

  test('one changed input changes the digest: where, when or how much', () => {
    const base = played().digest;
    expect(played(1, { x: 6 }).digest).not.toBe(base);
    expect(played(1, { at: 101 }).digest).not.toBe(base);
    expect(played(1, { amount: 8 }).digest).not.toBe(base);
  });

  test('another seed changes the digest, and so does one more minute', () => {
    const run = played();
    expect(played(2).digest).not.toBe(run.digest);
    run.step();
    expect(run.digest).not.toBe(played().digest);
  });

  test('a refused input changes nothing and is not saved', () => {
    const run = played();
    const { digest, world } = run;
    const before = { events: world.log.events.length, saved: run.inputs.length };
    expect(run.submit({ type: 'place', kind: 'nope', x: 0, y: 0 })).toBe(false);
    expect(run.submit({ type: 'place', kind: 'box', x: Infinity, y: 0 })).toBe(false);
    expect(run.submit({ type: 'move', id: 99, x: 1, y: 1 })).toBe(false);
    expect(run.submit({ type: 'remove', id: 99 })).toBe(false);
    expect(run.submit(sellFor(0))).toBe(false);
    expect(run.submit({ type: 'act', act: 'nope', args: {} })).toBe(false);
    expect(run.digest).toBe(digest);
    expect(world.log.events.length).toBe(before.events);
    expect(run.inputs.length).toBe(before.saved);
    expect(world.nextPartId).toBe(2);
  });

  test('layout edits place, move and remove parts, and each is replayed', () => {
    const run = new Run(fixtureRules(), 1);
    run.submit(place(1));
    run.submit(place(2));
    run.step();
    run.submit({ type: 'move', id: 1, x: 9, y: 9 });
    run.submit({ type: 'remove', id: 2 });
    expect([...run.world.parts.values()]).toEqual([{ id: 1, kind: 'box', x: 9, y: 9 }]);
    const again = roundTrip(run);
    expect([...again.world.parts.values()]).toEqual([{ id: 1, kind: 'box', x: 9, y: 9 }]);
    expect(again.digest).toBe(run.digest);
  });

  test('a negative zero and a zero are one input', () => {
    const a = new Run(fixtureRules(), 1);
    const b = new Run(fixtureRules(), 1);
    a.submit({ type: 'place', kind: 'box', x: -0, y: 0 });
    b.submit({ type: 'place', kind: 'box', x: 0, y: 0 });
    expect(a.digest).toBe(b.digest);
  });
});

describe('save', () => {
  test('a save under other rules does not restore', () => {
    const run = played();
    const other = fixtureRules([noise({ every: 30 })]);
    expect(other.revision).not.toBe(run.world.rules.revision);
    expect(restore(other, run.save())).toBeNull();
  });

  test('damaged saves do not parse or do not restore', () => {
    const save = played().save();
    expect(parseSave(null)).toBeNull();
    expect(parseSave('{')).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, v: 2 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, t: 1.5 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, seed: 'one' }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, inputs: [{ t: 5, command: { type: 'dance' } }] }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, inputs: [...save.inputs].reverse() }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...save, t: 200 }))).toBeNull();
    const refused = { ...save, inputs: [{ t: 0, command: { type: 'remove', id: 3 } }] };
    expect(restore(fixtureRules(), parseSave(JSON.stringify(refused))!)).toBeNull();
  });

  test('a save is a snapshot: later inputs do not reach it', () => {
    const run = new Run(fixtureRules(), 1);
    run.submit(place(1));
    const save = run.save();
    run.submit(place(2));
    expect(save.inputs.length).toBe(1);
    expect(run.save().inputs.length).toBe(2);
  });

  test('revisions follow the rows and the tuning', () => {
    expect(fixtureRules().revision).toBe(fixtureRules().revision);
    expect(makeRules({ parts: [partRow({ kind: 'crate', role: 'worker' })], systems: [noise()], acts: [sell] }).revision).not.toBe(fixtureRules().revision);
    expect(() => makeRules({ parts: [box, box], systems: [], acts: [] })).toThrow('duplicate part box');
    expect(() => makeRules({ parts: [], systems: [wind, wind], acts: [] })).toThrow('duplicate system wind');
  });
});

describe('draws', () => {
  const key = drawKey('test.draw');

  test('a draw depends on the seed, the name and what it is about, and nothing else', () => {
    const values = [draw(1, key, 2, 3), draw(1, key, 2, 4), draw(2, key, 2, 3), draw(1, drawKey('test.other'), 2, 3)];
    expect(new Set(values).size).toBe(4);
    expect(draw(1, key, 2, 3)).toBe(values[0]!);
    for (const v of values) expect(v >= 0 && v < 1).toBe(true);
  });

  test('registering another drawing system leaves the first one’s events as they were', () => {
    const only = played(1, {}, fixtureRules([noise()]));
    const both = played(1, {}, fixtureRules([noise(), wind]));
    const noisy = (run: Run) => run.world.log.events.filter(e => e.data.source === 'noise');
    expect(noisy(only).length).toBeGreaterThan(0);
    expect(noisy(both)).toEqual(noisy(only));
    expect(both.world.log.events.some(e => e.data.source === 'wind')).toBe(true);
  });
});

describe('event log', () => {
  test('the digest ignores the order of keys inside an event and sees every value', () => {
    const digestOf = (data: Record<string, number | string | boolean>) => {
      const log = new EventLog();
      log.append({ t: 4, kind: 'x', data });
      return log.digest;
    };
    expect(digestOf({ a: 1, b: 'two' })).toBe(digestOf({ b: 'two', a: 1 }));
    expect(digestOf({ a: 1, b: 'two' })).not.toBe(digestOf({ a: 1, b: 'twp' }));
    expect(digestOf({ a: 1 })).not.toBe(digestOf({ a: 1.0000001 }));
    expect(digestOf({ a: 1 })).not.toBe(digestOf({ a: '1' }));
    expect(digestOf({ a: true })).not.toBe(digestOf({ a: false }));
  });

  test('the digest depends on the minute and the order of events', () => {
    const a = new EventLog();
    a.append({ t: 1, kind: 'x', data: {} });
    a.append({ t: 2, kind: 'y', data: {} });
    const b = new EventLog();
    b.append({ t: 2, kind: 'y', data: {} });
    b.append({ t: 1, kind: 'x', data: {} });
    expect(a.digest).not.toBe(b.digest);
  });
});

describe('readings', () => {
  test('the clock reads in days, minutes of the day and 30-day months', () => {
    const run = new Run(fixtureRules([]), 1);
    const at = (t: number) => {
      run.world.t = t;
      return Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
    };
    expect(at(0)).toMatchObject({ day: 0, minute: 0, month: 0 });
    expect(at(2 * 1440 + 95)).toMatchObject({ day: 2, minute: 95, month: 0 });
    expect(at(30 * 1440 - 1)).toMatchObject({ day: 29, minute: 1439, month: 0 });
    expect(at(61 * 1440)).toMatchObject({ day: 61, minute: 0, month: 2 });
    expect([dayOf(1440), minuteOfDay(1441), monthOf(43200)]).toEqual([1, 1, 1]);
  });

  test('cost and revenue are the sums of their events, and systems add their own readings', () => {
    const run = played();
    const sum = (kind: string) => run.world.log.events.filter(e => e.kind === kind).reduce((n, e) => n + (e.data.amount as number), 0);
    const r = Object.fromEntries(readings(run.world).map(x => [x.key, x.value]));
    expect(sum('cost')).toBeGreaterThan(0);
    expect(r.cost).toBe(sum('cost'));
    expect(r.revenue).toBe(7);
    expect(r.bills).toBe(run.world.log.events.filter(e => e.data.source === 'noise').length);
  });
});

describe('play', () => {
  const layout = LAYOUTS.find(l => l.name === 'empty')!;
  const bot = BOTS.find(b => b.name === 'idle')!;
  const lines = (days: number, seed: number) => play(RULES, { layout, bot, days, seed }).lines;

  test('three days on the empty board with the idle bot', () => {
    const out = lines(3, 1);
    expect(out).toContain('day: 3');
    expect(out).toContain('replay: match');
    expect(out.at(-2)).toMatch(/^digest: [0-9a-f]{8}$/);
  });

  test('another seed or another length is another digest; the same is the same', () => {
    const digest = (days: number, seed: number) => lines(days, seed).find(l => l.startsWith('digest:'));
    expect(digest(3, 1)).toBe(digest(3, 1));
    expect(digest(3, 2)).not.toBe(digest(3, 1));
    expect(digest(4, 1)).not.toBe(digest(3, 1));
  });

  test('a bot’s inputs are part of the run, and a layout input the world refuses is an error', () => {
    const rules = fixtureRules();
    const seller = { name: 'seller', start: () => (w: { t: number }) => (w.t === 10 ? [sellFor(3)] : []) };
    const result = play(rules, { layout, bot: seller, days: 1, seed: 1 });
    expect(result.replayMatches).toBe(true);
    expect(result.lines).toContain('revenue: 3');
    const bad = { name: 'bad', inputs: [{ type: 'remove', id: 1 } as const] };
    expect(() => play(rules, { layout: bad, bot, days: 1, seed: 1 })).toThrow('layout bad');
  });
});
