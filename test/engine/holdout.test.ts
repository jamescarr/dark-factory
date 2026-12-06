import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { PROTECTED } from '../../src/engine/check';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { ratesOf, SCENARIOS } from '../../src/engine/holdout';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, passPorts, type PartRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings, whyReadings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;
const GATE = 5;

const inputs = LAYOUTS.find(l => l.name === 'loop-holdout')!.inputs;
const write: Command = { type: 'act', act: 'write scenario', args: { part: GATE } };

function started(extra: readonly Command[] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of [...inputs, ...extra]) expect(run.submit(command)).toBe(true);
  return run;
}
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));

describe('holdout scenarios on the loop', () => {
  test('changes whose checks were removed are still caught by the gate', () => {
    const run = started();
    runTo(run, 30 * DAY);
    const log = run.world.log.events;
    const removedRuns = log.filter(e => e.kind === 'run' && e.data.removed).map(e => e.data.id);
    expect(removedRuns.length).toBeGreaterThan(0);
    expect(Number(read(run)['checks removed'])).toBeGreaterThan(0);
    expect(Number(read(run)['caught by holdout'])).toBeGreaterThan(0);
    // The removed-check flag never applies to this gate: it never lets a change through that way.
    expect(log.some(e => e.kind === 'item' && e.data.op === 'check removed' && e.data.part === GATE)).toBe(false);
    // A change whose run removed the unit tests' check goes to the holdout gate, which fails some of them.
    const caught = log.filter(e => e.kind === 'item' && e.data.op === 'caught' && e.data.part === GATE && removedRuns.includes(e.data.id));
    expect(caught.length).toBeGreaterThan(0);
  });

  test('the failure report of the holdout gate names no check a run could remove', () => {
    const run = started();
    runTo(run, 30 * DAY);
    for (const e of run.world.log.events) {
      if (e.kind === 'item' && e.data.op === 'caught' && e.data.part === GATE) expect(e.data.blocked).toBeUndefined();
    }
    expect(read(run)['removals blocked']).toBe(0);
  });

  test('ten write scenario acts raise what it catches, and an eleventh is refused', () => {
    const none = started();
    runTo(none, 30 * DAY);
    const ten = started(Array.from({ length: 10 }, () => write));
    runTo(ten, 30 * DAY);
    const setting = (run: Run) => run.world.stations.get(GATE)!.settings[SCENARIOS.name];
    expect(setting(none)).toBe(0);
    expect(setting(ten)).toBe(10);
    expect(ten.world.hand.done).toBe(10);
    expect(Number(read(ten)['caught by holdout'])).toBeGreaterThan(Number(read(none)['caught by holdout']));
    expect(ten.submit(write)).toBe(false);
    const why = whyReadings(ten.world).find(r => r.act === 'write scenario')!;
    expect(why).toEqual({ act: 'write scenario', possible: false, reason: REASONS.scenariosFull });
  });

  test('only the act raises the setting, and each act takes the hand ninety minutes', () => {
    const run = started();
    expect(run.submit({ type: 'set', id: GATE, setting: SCENARIOS.name, value: 10 })).toBe(false);
    expect(run.submit({ type: 'act', act: 'write scenario', args: { part: 3 } })).toBe(false);
    expect(run.submit(write)).toBe(true);
    runTo(run, 89);
    expect(run.world.stations.get(GATE)!.settings[SCENARIOS.name]).toBe(0);
    runTo(run, 91);
    expect(run.world.stations.get(GATE)!.settings[SCENARIOS.name]).toBe(1);
  });

  test('every scenario written adds the row gain to correctness and fit, and nothing past the cap', () => {
    const row = RULES.parts.get('holdout scenarios')!;
    expect(ratesOf(row, { [SCENARIOS.name]: 0 })).toEqual(row.catchRates);
    const ten = ratesOf(row, { [SCENARIOS.name]: 10 });
    expect(ten.correctness).toBeGreaterThan(row.catchRates.correctness);
    expect(ten.fit).toBeGreaterThan(row.catchRates.fit);
    expect(ten.operability).toBe(row.catchRates.operability);
    for (const rate of Object.values(ten)) expect(rate).toBeLessThanOrEqual(1);
  });

  test('the summary line and a replay', () => {
    const { lines, replayMatches } = play(RULES, { layout: LAYOUTS.find(l => l.name === 'loop-holdout')!, bot: BOTS.find(b => b.name === 'idle')!, days: 30, seed: 1 });
    expect(replayMatches).toBe(true);
    expect(lines.some(line => /^caught by holdout: [1-9]\d*$/.test(line))).toBe(true);
    expect(lines.some(line => /^checks removed: [1-9]\d*$/.test(line))).toBe(true);
  });
});

describe('rows with scenarios', () => {
  const bad = (row: PartRow, why: RegExp) => expect(() => checkRow(row)).toThrow(why);
  const gate = { role: 'gate', ports: passPorts('change', 4, true), lens: 'x' } as const;
  const gain = { correctness: 0.05, fit: 0, operability: 0, maintainability: 0 };

  test('the shipped row passes, and the setting sits on its one grid', () => {
    expect(() => checkRow(RULES.parts.get('holdout scenarios')!)).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'k', ...gate, perScenario: gain, settings: [SCENARIOS] }))).not.toThrow();
    bad(partRow({ kind: 'k', ...gate, perScenario: gain, settings: [{ ...SCENARIOS, max: 5 }] }), /scenarios runs from/);
    bad(partRow({ kind: 'k', ...gate, perScenario: gain, settings: [{ ...SCENARIOS, act: undefined }] }), /scenarios runs from/);
  });

  test('only a gate with a lens takes scenarios, and never beside protected paths', () => {
    bad(partRow({ kind: 'k', role: 'worker', settings: [SCENARIOS] }), /gate with a lens/);
    bad(partRow({ kind: 'k', ...gate, settings: [SCENARIOS, PROTECTED] }), /no protected paths setting/);
  });

  test('a gain needs the setting, and a full set of scenarios never takes a rate past 1', () => {
    bad(partRow({ kind: 'k', ...gate, perScenario: gain }), /needs a scenarios setting/);
    bad(partRow({ kind: 'k', ...gate, perScenario: { ...gain, correctness: 1.5 } }), /gain per scenario is between 0 and 1/);
    bad(partRow({ kind: 'k', ...gate, catchRates: { ...gain, correctness: 0.8 }, perScenario: gain, settings: [SCENARIOS] }), /at most 1/);
  });
});
