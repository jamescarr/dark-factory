import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { clashes, CONFLICT, conflictChance, isModules } from '../../src/engine/conflict';
import type { Command } from '../../src/engine/input';
import { DEFECT, KINDS, type Change, type Ticket } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { wideLoopOf } from '../../src/engine/layouts/wide-loop';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  expect(run.submit(act(name, args))).toBe(true);
  do run.step();
  while (!idle(run));
}

function started(inputs: readonly Command[], days: number): Run {
  const run = new Run(RULES, 1);
  for (const command of inputs) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const clashed = (run: Run) => run.world.log.events.filter(e => e.kind === 'run' && e.data.conflict === true);

/** `wide-loop` and a second fixture, part 12, that makes one debt change which counts as merged and splits the codebase into `modules` more modules. */
function split(modules: number): Command[] {
  return [
    ...wideLoopOf(false),
    { type: 'place', kind: 'fixture', x: 0, y: 1200 },
    { type: 'set', id: 12, setting: 'item', value: 1 },
    { type: 'set', id: 12, setting: 'count', value: 1 },
    { type: 'set', id: 12, setting: 'kind', value: KINDS.indexOf('debt') },
    { type: 'set', id: 12, setting: 'modules', value: modules },
    { type: 'set', id: 12, setting: 'merged', value: 1 },
  ];
}

describe('the chance of a conflict', () => {
  test('is nothing for a run alone, rises with the square of the runs beside it, falls with the modules, and stops at its most', () => {
    expect(conflictChance(0, 1)).toBe(0);
    expect(conflictChance(4, 1)).toBeCloseTo(4 * conflictChance(2, 1), 12);
    expect(conflictChance(3, 3)).toBeCloseTo(conflictChance(3, 1) / 3, 12);
    expect(conflictChance(1000, 1)).toBe(CONFLICT.most);
  });

  test('a lower chance only takes conflicts away: whatever conflicts with fewer runs beside it conflicts with more, and with fewer modules', () => {
    let beside = 0;
    let modules = 0;
    for (let id = 1; id <= 400; id++) {
      for (let attempt = 1; attempt <= 3; attempt++) {
        if (clashes(1, id, attempt, conflictChance(2, 1))) expect(clashes(1, id, attempt, conflictChance(6, 1))).toBe(true);
        if (clashes(1, id, attempt, conflictChance(6, 4))) expect(clashes(1, id, attempt, conflictChance(6, 1))).toBe(true);
        if (clashes(1, id, attempt, conflictChance(6, 1))) beside += 1;
        if (clashes(1, id, attempt, conflictChance(6, 4))) modules += 1;
      }
    }
    expect(beside).toBeGreaterThan(modules);
    expect(modules).toBeGreaterThan(0);
  });

  test('a conflict leaves a correctness defect, and a number of modules is a whole number from one to the most one piece of work adds', () => {
    expect(CONFLICT.correctness).toBeLessThan(DEFECT.below);
    expect([0, 1, 4, 5, 1.5, -1].map(isModules)).toEqual([false, true, true, false, false, false]);
    expect(isModules('2')).toBe(false);
  });
});

describe('eight workers on one module', () => {
  test('conflict, where one worker never does, and what the unit tests miss merges with its defect', () => {
    const one = play(RULES, { layout: layout('loop'), bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1 });
    const wide = started(layout('wide-loop').inputs, 60);
    const alone = Object.fromEntries(one.lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
    expect(alone.conflicts).toBe('0');
    expect(alone['conflicts merged']).toBe('0');
    expect(alone.modules).toBe('1');
    expect(read(wide).conflicts as number).toBeGreaterThan(0);
    expect(read(wide)['conflicts merged'] as number).toBeGreaterThan(0);
    expect(clashed(wide).length).toBeGreaterThan(10);
    for (const run of clashed(wide)) expect(run.data.correctness as number).toBeLessThanOrEqual(CONFLICT.correctness);
  });

  test('a conflict a gate catches bounces the change to rework, and the first one opens the merge queue', () => {
    const wide = started(layout('wide-loop').inputs, 60);
    const caught = wide.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'caught' && e.data.conflict === true);
    expect(caught.length).toBe(read(wide).conflicts as number);
    for (const event of caught) {
      const change = wide.world.items.get(event.data.id as number) as Change;
      expect(change.attempt).toBeGreaterThanOrEqual(event.data.attempt as number);
    }
    expect(wide.world.unlocks.reached).toContain('first conflict');
    expect(started(layout('loop').inputs, 60).world.unlocks.reached).not.toContain('first conflict');
  });
});

describe('the merge queue', () => {
  test('catches every conflict that reaches it, so none merges, and bills ci for the looks', () => {
    const wide = started(layout('wide-loop').inputs, 60);
    const queued = started(layout('wide-loop-queued').inputs, 60);
    expect(read(wide)['conflicts merged'] as number).toBeGreaterThan(0);
    expect(read(queued)['conflicts merged']).toBe(0);
    expect(read(queued).conflicts as number).toBeGreaterThan(read(wide).conflicts as number);
    for (const item of queued.world.items.values()) if (item.type === 'change' && item.merged) expect(item.conflict).not.toBe(true);
    expect(read(queued)['gate cost'] as number).toBeGreaterThan(read(wide)['gate cost'] as number);
    // Its lens sees nothing but a conflict: every change it fails for a defect is a conflict, bar its rare flaky failures.
    const queue = 11;
    const named = queued.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'caught' && e.data.part === queue && e.data.falsePositive === false);
    expect(named.length).toBeGreaterThan(0);
    for (const event of named) expect(event.data.conflict === true || event.data.correctness === true).toBe(true);
  });

  test('is a gate that sees conflicts, and only a gate with a lens may', () => {
    const row = RULES.parts.get('merge queue')!;
    expect([row.role, row.lens, row.seesConflicts]).toEqual(['gate', 'queue', true]);
    expect(row.unlock).toBe('first conflict');
    expect(() => checkRow(partRow({ kind: 'k', role: 'gate', seesConflicts: true }))).toThrow(/gate with a lens/);
    expect(() => checkRow(partRow({ kind: 'k', role: 'worker', seesConflicts: true, lens: 'k' }))).toThrow(/gate with a lens/);
  });
});

describe('modules', () => {
  test('merged debt work that splits the codebase adds its modules, and more modules mean fewer conflicts', () => {
    const base = started(wideLoopOf(false), 30);
    const wider = started(split(CONFLICT.split), 30);
    expect(read(base).modules).toBe(1);
    expect(read(wider).modules).toBe(1 + CONFLICT.split);
    expect(clashed(wider).length).toBeLessThan(clashed(base).length / 2);
  });

  test('a debt ticket a worker ships carries its modules to its change and into the stock once merged; other kinds add none', () => {
    const inputs = (kind: 'debt' | 'feature'): Command[] => [
      { type: 'open' },
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'count', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 5 },
      // A feature is the fixture's kind to begin with.
      ...(kind === 'debt' ? [{ type: 'set', id: 1, setting: 'kind', value: KINDS.indexOf(kind) } satisfies Command] : []),
      { type: 'set', id: 1, setting: 'modules', value: 2 },
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'place', kind: 'merge', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
      { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    ];
    const debt = started(inputs('debt'), 1);
    expect([...debt.world.items.values()].filter((i): i is Change => i.type === 'change').map(c => [c.merged, c.modules])).toEqual([[true, 2]]);
    expect(read(debt).modules).toBe(3);
    const feature = started(inputs('feature'), 1);
    expect([...feature.world.items.values()].filter((i): i is Change => i.type === 'change').map(c => [c.merged, c.modules])).toEqual([[true, undefined]]);
    expect(read(feature).modules).toBe(1);
  });
});

describe('writing a ticket that splits the codebase', () => {
  test('a debt ticket may carry modules, and the act refuses modules on any other work, or a number that is not a whole count of them', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'write ticket', { kind: 'debt', modules: 3 });
    doAct(run, 'write ticket', { kind: 'debt' });
    const tickets = [...run.world.items.values()].filter((i): i is Ticket => i.type === 'ticket');
    expect(tickets.map(t => [t.kind, t.modules])).toEqual([['debt', 3], ['debt', undefined]]);
    const refused: Record<string, number | string>[] = [{ modules: 2 }, { kind: 'bug', modules: 2 }, { kind: 'debt', modules: 0 }, { kind: 'debt', modules: CONFLICT.split + 1 }, { kind: 'debt', modules: 1.5 }];
    for (const args of refused) {
      expect([args, run.submit(act('write ticket', args))]).toEqual([args, false]);
    }
    expect(tickets).toHaveLength(2);
  });

  test('a request of another kind cannot be given modules, whatever kind the act names', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'add idea', { kind: 'bug' });
    const request = [...run.world.items.values()].find(i => i.type === 'request')!;
    expect(run.submit(act('write ticket', { item: request.id, kind: 'debt', modules: 2 }))).toBe(false);
    doAct(run, 'add idea', { kind: 'debt' });
    const debt = [...run.world.items.values()].filter(i => i.type === 'request').at(-1)!;
    doAct(run, 'write ticket', { item: debt.id, modules: 2 });
    expect(run.world.items.get(debt.id)).toMatchObject({ type: 'ticket', kind: 'debt', modules: 2 });
  });
});
