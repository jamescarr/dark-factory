import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { controlReading, partStateReading, type ControlReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { inspectorLines, portMeaning, tileLine } from '../../src/app/control';
import { partName, reachable } from '../../src/app/wiring';
import { openRun } from '../open';

const name = (id: number) => `part ${id}`;

function layoutRun(layout: string): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === layout)!.inputs) expect(run.submit(command)).toBe(true);
  return run;
}

const read = (run: Run, id: number): ControlReading => controlReading(run.world, id)!;

describe('what holds a part', () => {
  test('on freeze-on-alert deploy is held by the threshold while an incident is found, and let go when it closes', () => {
    const run = layoutRun('freeze-on-alert');
    let held = 0;
    let freed = 0;
    let was = false;
    for (let minute = 0; minute < 120 * 1440 && freed === 0; minute++) {
      // The player works each found incident as soon as the hand is free, so one closes.
      for (const [incident, found] of run.world.production.incidents) if (found.stage > 0) run.submit({ type: 'act', act: 'respond', args: { incident } });
      run.step();
      const now = read(run, 5).heldBy.length > 0;
      // The tile's word and the reading never disagree.
      expect(partStateReading(run.world, 5)!.state === 'held').toBe(now);
      if (now) {
        expect(read(run, 5).heldBy).toEqual([8]);
        expect(read(run, 5).on).toEqual(['hold']);
        expect(tileLine(read(run, 5), id => partName('threshold', id))).toBe('held by threshold 8');
        held++;
      } else {
        expect(read(run, 5).on).toEqual([]);
        if (was) freed++;
      }
      was = now;
    }
    expect(held).toBeGreaterThan(0);
    expect(freed).toBe(1);
  });

  test('a part nobody holds, and a part that is gone, name nothing', () => {
    const run = layoutRun('live');
    expect(read(run, 2).heldBy).toEqual([]);
    expect(controlReading(run.world, 99)).toBeNull();
  });
});

describe('a router shows its open output', () => {
  function routed(tap: boolean): Run {
    const run = openRun(new Run(RULES, 1));
    const commands = [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      { type: 'place', kind: 'ticket router', x: 240, y: 0 },
      { type: 'set', id: 2, setting: 'every', value: 15 },
      { type: 'set', id: 2, setting: 'count', value: 1 },
      ...(tap ? [{ type: 'tap', on: 'part', target: 2, to: 3, toPort: 'select' } as const] : []),
    ] as const;
    for (const command of commands) expect(run.submit(command)).toBe(true);
    return run;
  }

  test('it sends out of a until select reads 1 or more, then out of b', () => {
    const run = routed(true);
    expect(read(run, 3).live).toBe('a');
    expect(tileLine(read(run, 3), name)).toBe('sends out of a');
    expect(read(run, 3).on).toEqual([]);
    while (run.world.t < 60) run.step();
    expect(read(run, 3).live).toBe('b');
    expect(read(run, 3).on).toEqual(['select']);
    expect(inspectorLines(read(run, 3), name)).toEqual(['Work goes out of b now.']);
  });

  test('a part that does not switch has no open output', () => {
    expect(read(routed(false), 1).live).toBeNull();
  });
});

describe('a controller shows its level and where its input stands', () => {
  function withKind(kind: string): Run {
    const run = openRun(new Run(RULES, 1));
    for (const command of [{ type: 'place', kind: 'fixture', x: 0, y: 0 }, { type: 'place', kind, x: 240, y: 0 }] as const) expect(run.submit(command)).toBe(true);
    return run;
  }

  test('with nothing wired it says so', () => {
    const run = withKind('threshold');
    expect(run.submit({ type: 'set', id: 2, setting: 'level', value: 3 })).toBe(true);
    expect(read(run, 2).level).toEqual({ level: 3, input: null, side: null });
    expect(tileLine(read(run, 2), name)).toBe('level 3, no input');
    expect(inspectorLines(read(run, 2), name)).toEqual(['Nothing has reached its input yet; its level is 3.']);
  });

  test('a part that sends a number into it moves the input over, at and under the level', () => {
    // A fixture holding items is read by a tap; the number it reads is the reading of the tap.
    const run = withKind('threshold');
    expect(run.submit({ type: 'set', id: 1, setting: 'every', value: 1 })).toBe(true);
    expect(run.submit({ type: 'set', id: 1, setting: 'count', value: 5 })).toBe(true);
    expect(run.submit({ type: 'tap', on: 'part', target: 1, to: 2, toPort: 'in' })).toBe(true);
    for (let minute = 0; minute < 10; minute++) run.step();
    const input = read(run, 2).level!.input!;
    expect(input).toBeGreaterThan(0);
    for (const [level, side, word] of [
      [input - 1, 'over', 'over'],
      [input, 'at', 'at'],
      [input + 1, 'under', 'under'],
    ] as const) {
      if (level < 1) continue;
      expect(run.submit({ type: 'set', id: 2, setting: 'level', value: level })).toBe(true);
      const control = read(run, 2);
      expect(control.level).toEqual({ level, input, side });
      expect(tileLine(control, name)).toBe(`${input} ${word} level ${level}`);
    }
  });

  test('an autoscaler shows its level too, and a part with no level has none', () => {
    expect(read(withKind('autoscaler'), 2).level).toMatchObject({ input: null, side: null });
    expect(read(withKind('threshold'), 1).level).toBeNull();
  });
});

describe('the inspector wires a signal by keyboard', () => {
  test('a signal output offers every hold, select and trigger input on the board, and a signal input offers the signal outputs', () => {
    const run = openRun(new Run(RULES, 1));
    for (const kind of ['threshold', 'deploy', 'ticket router', 'rollback']) expect(run.submit({ type: 'place', kind, x: 0, y: 0 })).toBe(true);
    const parts = [...run.world.parts.values()];
    const rowOf = (kind: string) => RULES.parts.get(kind);
    const wires = [...run.world.wires.values()];
    const [threshold, deploy, router, rollback] = parts.map(p => p.id) as [number, number, number, number];
    const out = reachable(parts, rowOf, wires, { part: threshold, port: 'out', dir: 'out', carries: 'signal' });
    for (const target of [{ part: deploy, port: 'hold' }, { part: router, port: 'select' }, { part: rollback, port: 'trigger' }]) expect(out).toContainEqual(target);
    const into = reachable(parts, rowOf, wires, { part: deploy, port: 'hold', dir: 'in', carries: 'signal' });
    expect(into).toContainEqual({ part: threshold, port: 'out' });
  });
});

describe('words', () => {
  test('a held part names every part holding it', () => {
    const held: ControlReading = { heldBy: [8, 9], live: null, level: null, on: ['hold'], stopped: null };
    expect(tileLine(held, name)).toBe('held by part 8, part 9');
    expect(inspectorLines(held, name)[0]).toStartWith('Held by part 8, part 9');
  });

  test('a part with nothing to say has no line', () => {
    expect(tileLine({ heldBy: [], live: null, level: null, on: [], stopped: null }, name)).toBeNull();
    expect(tileLine(null, name)).toBeNull();
    expect(inspectorLines(null, name)).toEqual([]);
  });

  test('every signal input a row lists with a standing meaning has a line saying it', () => {
    const named = new Set<string>();
    for (const row of RULES.parts.values()) for (const port of row.ports) if (port.dir === 'in' && port.carries === 'signal') named.add(port.name);
    for (const port of ['hold', 'select', 'trigger', 'scale']) expect(portMeaning(port)).not.toBe('');
    expect(portMeaning('in')).toBe('');
    for (const port of ['hold', 'select', 'trigger']) expect(named.has(port)).toBe(true);
  });
});
