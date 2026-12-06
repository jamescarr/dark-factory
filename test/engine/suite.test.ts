import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { average, DRIFT, worn } from '../../src/engine/drift';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { readings, seenReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { SIGHT } from '../../src/engine/sight';

const DAY = CLOCK.minutesPerDay;

const inputsOf = (layout: string) => LAYOUTS.find(l => l.name === layout)!.inputs;

function started(layout: string, extra: readonly Command[] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of [...inputsOf(layout), ...extra]) expect(run.submit(command)).toBe(true);
  return run;
}

const runTo = (run: Run, days: number) => {
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
};

const read = (list: readonly { key: string; value: number | string }[], key: string) => list.find(r => r.key === key)?.value;
const truth = (run: Run, key: string) => read(readings(run.world), key) as number;
const seen = (run: Run, key: string) => read(seenReadings(run.world), key) as number | undefined;
const months = (run: Run) => String(read(readings(run.world), 'escaped by month')).split(', ').map(Number);

// The line's start tokens run dry before day 60, sooner as debt makes each run dearer; a second fund keeps it merging for all 90 days.
const FUND: Command = { type: 'fund', tank: 'root', amount: 8000 };
const UNIT = 'real catch rate, unit tests';

describe('coverage and the real catch rate', () => {
  test('on loop-unprotected coverage stays level while the real catch rate falls and more defects escape each month', () => {
    const run = started('loop-unprotected', [FUND]);
    const coverage: number[] = [];
    const real: number[] = [];
    for (const day of [1, 30, 60, 90]) {
      runTo(run, day);
      coverage.push(truth(run, 'coverage'));
      real.push(truth(run, UNIT));
    }
    expect(new Set(coverage).size).toBe(1);
    expect(real[0]!).toBeLessThanOrEqual(coverage[0]!);
    expect(real[1]!).toBeLessThan(real[0]!);
    expect(real[2]!).toBeLessThan(real[1]!);
    expect(real[3]!).toBeLessThan(real[2]!);
    const escaped = months(run);
    expect(escaped).toHaveLength(3);
    expect(escaped[1]!).toBeGreaterThan(escaped[0]!);
    expect(escaped[2]!).toBeGreaterThan(escaped[1]!);
  });

  test('each removed check takes one step off the rates of its own lens only, and a protected gate never wears', () => {
    const rates = { correctness: 0.7, fit: 0.1, operability: 0.1, maintainability: 0.3 };
    expect(worn(rates, 0)).toBe(rates);
    expect(worn(rates, 1).correctness).toBeCloseTo(0.7 * (1 - DRIFT.step), 12);
    expect(worn(rates, 3).fit).toBeCloseTo(0.1 * (1 - DRIFT.step) ** 3, 12);
    expect(average(worn(rates, 5))).toBeLessThan(average(worn(rates, 4)));

    const protectedRun = started('loop-protected');
    runTo(protectedRun, 30);
    expect(truth(protectedRun, 'checks removed')).toBe(0);
    expect(truth(protectedRun, UNIT)).toBe(truth(protectedRun, 'coverage'));

    const open = started('loop-unprotected');
    runTo(open, 30);
    expect(truth(open, 'checks removed')).toBeGreaterThan(0);
    expect(truth(open, UNIT)).toBeLessThan(truth(open, 'coverage'));
    // The nominal figure is the same whether or not checks were removed.
    expect(truth(open, 'coverage')).toBe(truth(protectedRun, 'coverage'));
  });

  test('the holdout gate keeps its real catch rate while the unit tests wear', () => {
    const run = started('loop-holdout');
    runTo(run, 30);
    expect(truth(run, 'checks removed')).toBeGreaterThan(0);
    expect(truth(run, UNIT)).toBeLessThan(25);
    expect(truth(run, 'real catch rate, holdout')).toBeGreaterThan(0);
    const nominal = started('loop-holdout');
    expect(truth(nominal, 'real catch rate, holdout')).toBe(truth(run, 'real catch rate, holdout'));
  });
});

describe('what the player sees of the suite', () => {
  test('--seen on loop-unprotected-mutation shows coverage and the real catch rate falling below it', () => {
    const run = started('loop-unprotected-mutation');
    runTo(run, 30);
    const early = seen(run, UNIT)!;
    runTo(run, 90);
    const late = seen(run, UNIT)!;
    expect(seen(run, 'coverage')).toBeGreaterThan(0);
    expect(late).toBeLessThan(early);
    expect(late).toBeLessThan(seen(run, 'coverage')!);
    // Never the hidden count of what escaped.
    expect(seen(run, 'escaped by month')).toBeUndefined();
  });

  test('the real catch rate needs the mutation testing sensor, and coverage needs the delivery sensor', () => {
    const without = started('loop-unprotected');
    runTo(without, 10);
    const keys = seenReadings(without.world).map(r => r.key);
    expect(keys).not.toContain('coverage');
    expect(keys.filter(key => key.startsWith('real catch rate'))).toEqual([]);

    const delivery = started('loop-unprotected', [{ type: 'place', kind: 'metrics', x: 480, y: 320 }]);
    runTo(delivery, 10);
    expect(seen(delivery, 'coverage')).toBeGreaterThan(0);
    expect(seen(delivery, UNIT)).toBeUndefined();

    const mutation = started('loop-unprotected', [{ type: 'place', kind: 'mutation testing', x: 480, y: 320 }]);
    runTo(mutation, 10);
    expect(seen(mutation, UNIT)).toBeGreaterThan(0);
    expect(seen(mutation, 'coverage')).toBeUndefined();
  });

  test('every lens a gate looks with has a place in the sight table, in the suite group', () => {
    const lenses = new Set(PARTS.flatMap(p => (p.role === 'gate' && p.lens !== null && p.screens === null && !p.seesConflicts ? [p.lens] : [])));
    for (const lens of lenses) expect(SIGHT[`real catch rate, ${lens}`]).toBe('suite');
    expect(Object.keys(SIGHT).filter(key => key.startsWith('real catch rate, ')).length).toBe(lenses.size);
  });
});

describe('the mutation testing sensor', () => {
  const place: Command = { type: 'place', kind: 'mutation testing', x: 1200, y: 400 };
  const row = RULES.parts.get('mutation testing')!;

  test('it is a sensor that reports the suite group and nothing else', () => {
    expect(row.role).toBe('sensor');
    expect(row.reports).toEqual(['suite']);
    expect(row.perGate).toBeGreaterThan(0);
    expect(row.rent).toBeGreaterThan(0);
  });

  test('it bills ci each day in proportion to the gates placed', () => {
    const bills = (layout: string, days: number) => {
      const run = started(layout, [place]);
      runTo(run, days);
      const billed = run.world.log.events.filter(e => e.kind === 'cost' && e.data.source === 'sensors');
      expect(billed.every(e => e.data.account === 'ci')).toBe(true);
      return billed.reduce((sum, e) => sum + (e.data.amount as number), 0);
    };
    expect(bills('loop', 10)).toBeCloseTo((row.perGate * 1 * 10) / CLOCK.daysPerMonth, 6);
    expect(bills('loop-holdout', 10)).toBeCloseTo((row.perGate * 2 * 10) / CLOCK.daysPerMonth, 6);
  });

  test('it changes nothing in the run but what it costs', () => {
    const bare = started('loop-unprotected');
    const sensed = started('loop-unprotected', [place]);
    runTo(bare, 30);
    runTo(sensed, 30);
    for (const key of ['merged', 'caught', 'checks removed', 'escaped by month', UNIT]) expect(truth(sensed, key)).toEqual(truth(bare, key));
    expect(truth(sensed, 'cost')).toBeGreaterThan(truth(bare, 'cost'));
    expect(truth(sensed, 'sensor cost')).toBeGreaterThan(0);
  });

  test('perGate is a sensor’s bill and never negative', () => {
    expect(() => checkRow(partRow({ kind: 'x', role: 'sensor', perGate: -1 }))).toThrow('perGate');
    expect(() => checkRow(partRow({ kind: 'x', role: 'gate', perGate: 5 }))).toThrow('only a sensor');
    expect(() => checkRow(partRow({ kind: 'x', role: 'sensor', perGate: 5 }))).not.toThrow();
  });
});
