import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { headroom } from '../../src/engine/effect';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { effectRow, type OutsideRow } from '../../src/engine/outside';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { COOLDOWN, LEVEL, SCALE, TEST } from '../../src/engine/signal';
import { SYSTEMS } from '../../src/engine/systems';
import { deckOf } from '../../src/engine/systems/deck';
import { outsideOf } from '../../src/engine/systems/outside';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const place = (kind: string, x = 0): Command => ({ type: 'place', kind, x, y: 0 });
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });

/** Part 1 is production, part 2 an autoscaler. With `fed`, a tap on production's load feeds the autoscaler; the autoscaler's output goes to `scale`. */
const board = (users: number, fed = true): Command[] => [
  place('production'),
  place('autoscaler', 240),
  { type: 'traffic', users },
  ...(fed ? [{ type: 'tap', on: 'part', target: 1, to: 2, toPort: 'in' } as const] : []),
  { type: 'wire', from: 2, fromPort: 'out', to: 1, toPort: 'scale' },
];

const spike = effectRow({ minutes: 2880, traffic: 3 });

/** The catalog with a deck of one spike that lands every day; the run is stepped to the first landing and the deck then switched off. */
function landOnce(commands: readonly Command[]): { run: Run; landed: number } {
  const row: OutsideRow = { kind: 'traffic spike', perDay: 1, effect: spike };
  const rules = makeRules({
    parts: PARTS,
    systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf([row]) : s.name === 'outside' ? outsideOf([row]) : s)),
    acts: ACTS,
  });
  const run = openRun(new Run(rules, 1));
  send(run, ...commands);
  while (events(run, 'outside').length === 0) run.step();
  send(run, { type: 'deck', dealt: false });
  return { run, landed: events(run, 'outside')[0]!.t };
}

const cooldown = RULES.parts.get('autoscaler')!.settings.find(s => s.name === COOLDOWN.name)!.value;
const extra = RULES.parts.get('production')!.scaleUp!;

describe('the autoscaler', () => {
  test('meets a spike the same minute it lands: production never goes down, and the headroom is tripled while it lasts', () => {
    const { run, landed } = landOnce(board(300));
    const own = RULES.parts.get('production')!.headroom;
    expect(headroom(run.world)).toBe(own * extra.factor);
    runTo(run, landed + 3 * DAY);
    expect(read(run)).toMatchObject({ 'peak users': 900, 'outage minutes': 0 });
    // The spike's 2880 minutes, the minute it landed in, and the cooldown after it.
    expect(read(run)['minutes scaled up']).toBe(2880 + cooldown + 1);
    expect(headroom(run.world)).toBe(own);
  });

  test('with its input unwired it does nothing: the same spike takes production down', () => {
    const { run, landed } = landOnce(board(300, false));
    runTo(run, landed + 3 * DAY);
    expect(read(run)['outage minutes']).toBeGreaterThanOrEqual(2880);
    expect(read(run)['minutes scaled up']).toBe(0);
    expect(events(run, 'cost').filter(e => e.data.source === 'autoscaling')).toHaveLength(0);
  });

  test('sends 1 the minute its input reaches the level and 0 exactly `cooldown` minutes after it falls under', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, ...board(100), set(2, 'cooldown', 30));
    runTo(run, 10);
    expect(run.world.stations.get(1)!.signals.get('scale')).toBe(0);
    send(run, { type: 'traffic', users: 400 });
    runTo(run, 100);
    send(run, { type: 'traffic', users: 349 });
    runTo(run, 200);
    const tap = events(run, 'signal').filter(e => e.data.tap !== undefined);
    const out = events(run, 'signal').filter(e => e.data.wire !== undefined && e.data.port === 'scale');
    const rose = tap.find(e => e.data.value === 400)!;
    const fell = tap.find(e => e.data.value === 349)!;
    expect(out.map(e => [e.t, e.data.value])).toEqual([
      [rose.t, 1],
      [fell.t + 30, 0],
    ]);
  });

  test('a dip under the level shorter than the cooldown does not let go', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, ...board(400));
    runTo(run, 50);
    send(run, { type: 'traffic', users: 100 });
    runTo(run, 80);
    send(run, { type: 'traffic', users: 400 });
    runTo(run, 400);
    expect(run.world.stations.get(1)!.signals.get('scale')).toBe(1);
    expect(events(run, 'signal').filter(e => e.data.wire !== undefined && e.data.value === 0)).toHaveLength(0);
  });

  test('bills cloud for each scaled-up minute, a day at a time', () => {
    const { run, landed } = landOnce(board(300));
    runTo(run, Math.ceil((landed + 2880 + cooldown + 2) / DAY) * DAY + 1);
    const bills = events(run, 'cost').filter(e => e.data.source === 'autoscaling');
    expect(bills.length).toBeGreaterThan(1);
    for (const bill of bills) {
      expect(bill.data.account).toBe('cloud');
      expect(bill.data.amount as number).toBeLessThanOrEqual(extra.perDay + 1e-9);
      expect(bill.t % DAY).toBe(0);
    }
    const total = bills.reduce((sum, e) => sum + (e.data.amount as number), 0);
    expect(total).toBeCloseTo(((2880 + cooldown + 1) * extra.perDay) / DAY, 6);
  });

  test('a factory without the autoscaler is billed nothing for it', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, place('production'), { type: 'traffic', users: 900 });
    runTo(run, 3 * DAY);
    expect(events(run, 'cost').filter(e => e.data.source === 'autoscaling')).toHaveLength(0);
    expect(read(run)['minutes scaled up']).toBe(0);
  });
});

describe('rows', () => {
  const ok = (spec: Parameters<typeof partRow>[0]) => () => checkRow(partRow(spec));
  const release = { name: 'in', dir: 'in', carries: 'release', queue: 1 } as const;
  const signalIn = { name: 'in', dir: 'in', carries: 'signal', queue: 1 } as const;
  const signalOut = { name: 'out', dir: 'out', carries: 'signal' } as const;
  const serving = { kind: 'x', role: 'controller', serves: true, headroom: 10, ports: [release, SCALE], scaleUp: { factor: 2, perDay: 1 } } as const;

  test('a part with a scale-up serves, takes `scale` and multiplies by more than 1', () => {
    expect(ok(serving)).not.toThrow();
    expect(ok({ ...serving, scaleUp: { factor: 1, perDay: 1 } })).toThrow('more than 1');
    expect(ok({ ...serving, scaleUp: { factor: 2, perDay: -1 } })).toThrow('at least 0 a day');
    expect(ok({ ...serving, ports: [release] })).toThrow('has a scale input');
    expect(ok({ ...serving, serves: false, headroom: 0, ports: [...serving.ports, { name: 'done', dir: 'out', carries: 'release' }] })).toThrow('serves and has a scale input');
    expect(ok({ ...serving, scaleUp: null })).toThrow('only a part with a scale-up has a scale input');
    expect(ok({ ...serving, ports: [release, { ...SCALE, carries: 'change' }] })).toThrow('scale is a signal input');
  });

  test('a part that autoscales has one signal in, one signal out, and level and cooldown settings', () => {
    const spec = { kind: 'x', role: 'controller', autoscales: true, ports: [signalIn, signalOut], settings: [LEVEL, COOLDOWN] } as const;
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, ports: [signalIn] })).toThrow('one signal input and one signal output');
    expect(ok({ ...spec, compares: true, settings: [LEVEL, COOLDOWN, TEST] })).toThrow('does not compare');
    expect(ok({ ...spec, settings: [COOLDOWN] })).toThrow('has a level setting');
    expect(ok({ ...spec, settings: [LEVEL] })).toThrow('has a cooldown setting');
  });

  test('production is the one row with a `scale` input, and the autoscaler the one that autoscales', () => {
    const rows = [...RULES.parts.values()];
    expect(rows.filter(r => r.ports.some(p => p.name === 'scale')).map(r => r.kind)).toEqual(['production']);
    expect(rows.filter(r => r.autoscales).map(r => r.kind)).toEqual(['autoscaler']);
  });
});

describe('the live-autoscaled layout', () => {
  const idle = BOTS.find(b => b.name === 'idle')!;
  const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
  const num = (lines: readonly string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
  // Seed 4 deals a traffic spike on day 9, before any incident has taken production down; 200 users is under the headroom and three times that is over it.
  const run = (name: string) => play(RULES, { layout: layout(name), bot: idle, days: 60, seed: 4, users: 200 });

  test('has no outage from the spike, and a larger cloud bill, than `live` on the same seed', () => {
    const plain = run('live');
    const scaled = run('live-autoscaled');
    expect(scaled.replayMatches).toBe(true);
    expect(num(plain.lines, 'minutes scaled up')).toBe(0);
    expect(num(scaled.lines, 'minutes scaled up')).toBeGreaterThan(0);
    expect(num(scaled.lines, 'outage minutes')).toBeLessThan(num(plain.lines, 'outage minutes'));
    expect(num(scaled.lines, 'cost')).toBeGreaterThan(num(plain.lines, 'cost'));
    // Everything the spike did not touch is the same: the incidents come from the seed alone.
    expect(num(scaled.lines, 'incidents')).toBe(num(plain.lines, 'incidents'));
    expect(num(scaled.lines, 'merged')).toBe(num(plain.lines, 'merged'));
  });
});
