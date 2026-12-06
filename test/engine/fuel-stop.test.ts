import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { Run } from '../../src/engine/run';
import { FLOOR, TANKS } from '../../src/engine/tank';
import { openRun } from '../open';

const DAY = 1440;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const idle = BOTS.find(b => b.name === 'idle')!;

function summary(inputs: readonly Command[], days: number): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: { name: 'x', inputs }, bot: idle, days, seed: 1 });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

function started(commands: readonly Command[]): Run {
  const run = openRun(new Run(RULES, 1));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

/** The layout with the fuel stop (part 8) and its wire taken out. */
const withoutPart = layout('fuel-stop').inputs.filter(c => !(c.type === 'place' && c.kind === 'fuel stop') && !(c.type === 'wire' && c.from === 8));

const worker = (run: Run) => run.world.stations.get(3)!;
const advance = (run: Run, minutes: number) => {
  for (let i = 0; i < minutes; i++) run.step();
};

describe('the fuel stop row', () => {
  const spec = { kind: 'x', role: 'controller', gauges: true, ports: [{ name: 'stop', dir: 'out', carries: 'signal' }], settings: [FLOOR] } as const;
  const ok = (row: Parameters<typeof partRow>[0]) => () => checkRow(partRow(row));

  test('gauges the root with one signal output, no input and a floor setting', () => {
    expect(ok(spec)).not.toThrow();
    expect(ok({ ...spec, ports: [] })).toThrow('one signal output and no input');
    expect(ok({ ...spec, ports: [...spec.ports, { name: 'in', dir: 'in', carries: 'signal', queue: 1 }] })).toThrow('one signal output and no input');
    expect(ok({ ...spec, ports: [{ name: 'stop', dir: 'out', carries: 'change' }] })).toThrow('one signal output and no input');
    expect(ok({ ...spec, settings: [] })).toThrow('has a floor setting');
    expect(ok({ ...spec, settings: [{ ...FLOOR, max: 1 }] })).toThrow('has a floor setting');
  });

  test('is on the shelf with a floor of 0.02 to 0.5 of the tank', () => {
    const row = RULES.parts.get('fuel stop')!;
    expect(row.role).toBe('controller');
    expect(row.unlock).toBe('ten merges');
    expect(row.settings.map(s => [s.name, s.min, s.max])).toEqual([['floor', 0.02, 0.5]]);
  });
});

describe('the fuel-stop layout', () => {
  test('ends the month with tokens in the root tank and the stop holding the worker', () => {
    const month = summary(layout('fuel-stop').inputs, 30);
    expect(Number(month['root tank'])).toBeGreaterThan(0);
    expect(Number(month['minutes held'])).toBeGreaterThan(0);
    expect(summary(layout('loop-strict-large-tanks').inputs, 30)['root tank']).toBe('0');
  });

  test('gives up on fewer items than the same layout without the part and than loop-strict-large-tanks', () => {
    const gaveUp = (inputs: readonly Command[]) => Number(summary(inputs, 60)['gave up']);
    const stopped = gaveUp(layout('fuel-stop').inputs);
    expect(gaveUp(withoutPart)).toBeGreaterThan(stopped);
    expect(gaveUp(layout('loop-strict-large-tanks').inputs)).toBeGreaterThan(stopped);
  });

  test('a stopped worker draws nothing from the root, and the stop is on while the root is under the floor', () => {
    const run = started(layout('fuel-stop').inputs);
    while (worker(run).signals.get('hold') !== 1) run.step();
    const { tanks } = run.world;
    expect(tanks.root).toBeLessThan(FLOOR.value * tanks.filled);
    let stopped = 0;
    for (let i = 0; i < 5 * DAY; i++) {
      const held = worker(run).signals.get('hold') === 1;
      const root = tanks.root;
      run.step();
      if (held) {
        stopped += 1;
        expect(tanks.root).toBeGreaterThanOrEqual(root);
      }
      expect(worker(run).signals.get('hold')).toBe(tanks.root < FLOOR.value * tanks.filled ? 1 : 0);
    }
    expect(stopped).toBeGreaterThan(0);
  });

  test('lets go when the player funds the root past the floor', () => {
    const run = started(layout('fuel-stop').inputs);
    while (worker(run).signals.get('hold') !== 1) run.step();
    expect(run.submit({ type: 'fund', tank: 'root', amount: 3000 })).toBe(true);
    advance(run, 5);
    expect(run.world.tanks.root).toBeGreaterThan(FLOOR.value * run.world.tanks.filled);
    expect(worker(run).signals.get('hold')).toBe(0);
  });

  test('a higher floor stops the worker sooner', () => {
    const run = (floor: number) => {
      const r = started([...layout('fuel-stop').inputs, { type: 'set', id: 8, setting: 'floor', value: floor }]);
      while (worker(r).signals.get('hold') !== 1 && r.world.t < 60 * DAY) r.step();
      return r.world.t;
    };
    expect(run(0.3)).toBeLessThan(run(0.05));
  });
});
