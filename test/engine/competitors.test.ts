import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { competitorShips } from '../../src/engine/deck/competitor-ships';
import type { Request } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkOutside, effectRow, type OutsideRow } from '../../src/engine/outside';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings, seenReadings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { SYSTEMS } from '../../src/engine/systems';
import { competitorsOf } from '../../src/engine/systems/competitors';
import { deckOf } from '../../src/engine/systems/deck';
import { worthState } from '../../src/engine/worth';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const hundredths = (n: number) => Math.round(n * 100) / 100;

/** The catalog with a deck of one row that lands every day, so a competitor ships daily. */
function daily(over: Partial<OutsideRow> = {}): ReturnType<typeof makeRules> {
  const row: OutsideRow = { ...competitorShips, perDay: 1, ...over };
  return makeRules({
    parts: PARTS,
    systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf([row]) : s.name === 'competitors' ? competitorsOf([row]) : s)),
    acts: ACTS,
  });
}

/** A run of the collector layout with `users` pinned. */
function collecting(rules: ReturnType<typeof makeRules>, users: number): Run {
  const run = new Run(rules, 1);
  for (const command of layout('collector').inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  return run;
}

const devalued = (run: Run) => run.world.log.events.filter(e => e.kind === 'request' && e.data.op === 'devalued');

describe('the row', () => {
  test('a competitor row keeps a share above 0 and below 1, opens no incident and is not a market event', () => {
    const bad = (row: Partial<OutsideRow>) => () => checkOutside({ kind: 'x', perDay: 0.1, competitor: { keeps: 0.5 }, ...row });
    expect(bad({})).not.toThrow();
    expect(bad({ competitor: { keeps: 0 } })).toThrow('keeps a share');
    expect(bad({ competitor: { keeps: 1 } })).toThrow('keeps a share');
    expect(bad({ effect: effectRow({ down: true }) })).toThrow('no effect');
    expect(bad({ market: { op: 'drift', reach: 0, price: 1, worse: 0, by: 0, days: 0 } })).toThrow('not both');
  });

  test('a changed share is a changed save revision', () => {
    const revision = (keeps: number) => daily({ competitor: { keeps } }).revision;
    expect(revision(0.3)).not.toBe(revision(0.2));
  });
});

describe('a competitor ships', () => {
  test('each landing takes most of the value of the most wanted request in the backlog that no competitor has taken from', () => {
    const run = collecting(daily(), 1000);
    const arrived = new Map<number, { value: number; wanted: number }>();
    const hit = new Set<number>();
    let seen = 0;
    while (run.world.t < 12 * DAY) {
      run.step();
      const events = run.world.log.events;
      for (; seen < events.length; seen++) {
        const { kind, data } = events[seen]!;
        if (kind === 'request' && data.op === 'arrived') arrived.set(data.id as number, { value: data.value as number, wanted: data.wanted as number });
        if (kind !== 'request' || data.op !== 'devalued') continue;
        const id = data.id as number;
        // What the backlog held when it landed: every request is still a request, and none wanted more that was not already taken from.
        const waiting = [...run.world.items.values()].filter((item): item is Request => item.type === 'request' && !hit.has(item.id) && item.id !== id);
        for (const other of waiting) expect(other.wanted).toBeLessThanOrEqual(arrived.get(id)!.wanted);
        const was = arrived.get(id)!.value;
        expect(data.value).toBe(Math.max(0.01, hundredths(was * competitorShips.competitor!.keeps)));
        expect(data.lost).toBe(hundredths(was - (data.value as number)));
        expect((run.world.items.get(id) as Request).value).toBe(data.value as number);
        hit.add(id);
      }
    }
    expect(hit.size).toBeGreaterThanOrEqual(10);
    const total = devalued(run).reduce((sum, e) => hundredths(sum + (e.data.lost as number)), 0);
    expect(total).toBeGreaterThan(0);
    expect(read(run)['value lost to competitors']).toBe(total);
  });

  test('the value lost is hidden truth: no sensor reports it', () => {
    const run = collecting(daily(), 1000);
    while (run.world.t < 6 * DAY) run.step();
    expect(read(run)['value lost to competitors']).toBeGreaterThan(0);
    expect(seenReadings(run.world).map(r => r.key)).not.toContain('value lost to competitors');
  });

  test('with no users there is no backlog, and a landing takes nothing', () => {
    const run = collecting(daily(), 0);
    while (run.world.t < 10 * DAY) run.step();
    expect(run.world.log.events.filter(e => e.kind === 'competitor').length).toBe(10);
    expect(devalued(run)).toEqual([]);
    expect(read(run)['value lost to competitors']).toBe(0);
  });

  test('a request nobody asked for, the player’s own idea, is not taken from', () => {
    const run = new Run(daily(), 1);
    for (const command of [{ type: 'open' as const }, { type: 'traffic' as const, users: 0 }]) expect(run.submit(command)).toBe(true);
    expect(run.submit({ type: 'act', act: 'add idea', args: {} })).toBe(true);
    while (run.world.t < 5 * DAY) run.step();
    expect([...run.world.items.values()].filter(item => item.type === 'request')).toHaveLength(1);
    expect(devalued(run)).toEqual([]);
  });

  test('the market is told, so a feature built from the request afterwards carries what is left of its value', () => {
    const run = collecting(daily(), 1000);
    while (run.world.t < 6 * DAY && devalued(run).length === 0) run.step();
    const [event] = devalued(run);
    expect(event).toBeDefined();
    expect(worthState(run.world)!.asked.get(event!.data.id as number)!.value).toBe(event!.data.value as number);
  });

  test('building the request users want most after the event earns less than the same run with no competitor', () => {
    const built = (dealt: boolean) => {
      const run = collecting(daily(), 1000);
      if (!dealt) expect(run.submit({ type: 'deck', dealt: false })).toBe(true);
      const policy = BOTS.find(b => b.name === 'loudest-first')!.start();
      while (run.world.t < 90 * DAY && run.world.ended === null) {
        for (const command of policy(run.world)) run.submit(command);
        run.step();
      }
      return read(run)['value of requests built'] as number;
    };
    const lost = built(true);
    const none = built(false);
    expect(Number.isFinite(none)).toBe(true);
    expect(lost).toBeLessThan(none);
  });
});

describe('as shipped', () => {
  test('on seed 1 the shipped deck has a competitor ship within 360 days of a collector run, and the run replays', () => {
    const { lines, replayMatches } = play(RULES, { layout: layout('collector'), bot: BOTS.find(b => b.name === 'idle')!, days: 360, seed: 1, users: 1000 });
    expect(replayMatches).toBe(true);
    const lost = Number(lines.find(l => l.startsWith('value lost to competitors: '))!.slice('value lost to competitors: '.length));
    expect(lost).toBeGreaterThan(0);
  });
});
