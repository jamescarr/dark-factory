import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { findWorker } from '../../src/engine/held';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { evaluator } from '../../src/engine/parts/evaluator';
import { play } from '../../src/engine/play';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { SYSTEMS } from '../../src/engine/systems';
import { ACTS } from '../../src/engine/acts';
import { openRun } from '../open';

const DAY = 1440;
const idle = BOTS.find(b => b.name === 'idle')!;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

function summary(name: string, seed: number, days: number): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: layout(name), bot: idle, days, seed });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

function ran(rules: typeof RULES, commands: readonly Command[], days: number, seed = 1): Run {
  const run = openRun(new Run(rules, seed));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

const place = (kind: string, y = 0): Command => ({ type: 'place', kind, x: 0, y });
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const tokenBills = (run: Run) => events(run, 'cost').filter(e => e.data.account === 'tokens').reduce((sum, e) => sum + (e.data.amount as number), 0);

/** A fixture of changes with every quality field at 0.1, so each one has defects to find, into an evaluator. */
const flawed = (rules: typeof RULES, rounds: number): Run =>
  ran(
    rules,
    [
      place('fixture'),
      set(1, 'item', 1),
      set(1, 'every', 120),
      set(1, 'count', 20),
      ...(['correctness', 'fit', 'operability', 'maintainability'] as const).map(f => set(1, f, 0.1)),
      place('evaluator', 100),
      ...(rounds === 3 ? [] : [set(2, 'rounds', rounds)]),
      wire(1, 'changes', 2, 'in'),
    ],
    4,
  );

describe('the loop-evaluator layout', () => {
  test('merges with no rework wire and no acts, and counts more rounds than merges', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = summary('loop-evaluator', seed, 5);
      expect(Number(s.merged)).toBeGreaterThan(0);
      expect(s.acts).toBe('0');
      expect(Number(s['evaluator rounds'])).toBeGreaterThan(Number(s.merged));
    }
    const run = ran(RULES, layout('loop-evaluator').inputs.slice(1), 0);
    expect([...run.world.wires.values()].some(w => w.toPort === 'rework')).toBe(false);
  });

  test('a merged change costs more tokens than in the loop, and a loop without the part counts no rounds', () => {
    for (const seed of [1, 2, 3]) {
      const per = (name: string) => {
        const run = ran(RULES, layout(name).inputs.slice(1), 5, seed);
        return tokenBills(run) / events(run, 'item', 'merged').length;
      };
      expect(per('loop-evaluator')).toBeGreaterThan(per('loop'));
      expect(summary('loop', seed, 3)['evaluator rounds']).toBe('0');
    }
  });
});

describe('the evaluator', () => {
  test('with 1 round it never reworks: the change leaves as the worker made it', () => {
    const run = flawed(RULES, 1);
    expect(events(run, 'run')).toHaveLength(0);
    expect(events(run, 'item', 'round')).toHaveLength(0);
    expect(events(run, 'item', 'caught').length).toBeGreaterThan(0);
  });

  test('it reworks a change it fails, up to its rounds and no further', () => {
    for (const rounds of [2, 3, 5]) {
      const run = flawed(RULES, rounds);
      const next = events(run, 'item', 'round').map(e => e.data.round as number);
      expect(next.length).toBeGreaterThan(0);
      expect(Math.max(...next)).toBeLessThanOrEqual(rounds);
      expect(Math.max(...events(run, 'run').map(e => e.data.attempt as number))).toBeLessThanOrEqual(rounds);
    }
    // Every extra round is another chance to pass.
    const passed = (rounds: number) => events(flawed(RULES, rounds), 'item', 'out').filter(e => e.data.port === 'done').length;
    expect(passed(5)).toBeGreaterThanOrEqual(passed(1));
  });

  test('a change that fails its last round leaves by failed, not done', () => {
    const run = flawed(RULES, 2);
    const station = run.world.stations.get(2)!;
    const failed = events(run, 'item', 'out').filter(e => e.data.port === 'failed');
    expect(failed.length).toBeGreaterThan(0);
    for (const e of failed) {
      const change = run.world.items.get(e.data.id as number)!;
      expect(change.type === 'change' && change.report?.attempt === change.attempt).toBe(true);
    }
    expect(station.rounds.size).toBeLessThanOrEqual(station.queues.get('in')!.items.length + station.work.length);
  });

  test('an item whose tank cannot pay for another round gives up and does no more work', () => {
    const dear = makeRules({ parts: PARTS.map(row => (row.kind === 'evaluator' ? { ...row, cost: 30 } : row)), systems: SYSTEMS, acts: ACTS });
    const run = flawed(dear, 5);
    const gaveUp = events(run, 'item', 'gave up');
    expect(gaveUp.length).toBeGreaterThan(0);
    expect(run.world.tanks.gaveUp).toBe(gaveUp.length);
    for (const e of gaveUp) {
      expect(events(run, 'run').some(r => r.data.id === e.data.id)).toBe(false);
      expect(run.world.stations.get(2)!.rounds.has(e.data.id as number)).toBe(false);
    }
  });

  test('its rounds setting is a gate with a model and a lens, on its grid', () => {
    expect(() => checkRow(evaluator)).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'x', role: 'worker', settings: evaluator.settings }))).toThrow('only a gate');
    const off = { ...evaluator, settings: [...evaluator.settings.filter(s => s.name !== 'rounds'), { name: 'rounds', min: 1, max: 9, step: 1, value: 3 }] };
    expect(() => checkRow(off)).toThrow('rounds runs from');
  });

  test('a hand finds no worker in it: it has a model but is a gate', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit(place('evaluator'))).toBe(true);
    expect(findWorker(run.world, 'change')).toBeNull();
  });
});
