import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { estimate, FACTS, isFact, meets } from '../../src/engine/route';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const idle = BOTS.find(b => b.name === 'idle')!;
const line = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);

function runOf(commands: readonly Command[], days: number): Run {
  const run = new Run(RULES, 1);
  for (const c of commands) expect(run.submit(c)).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

describe('what a wire condition may ask', () => {
  const change = (attempt: number) => ({ id: 4, type: 'change' as const, attempt }) as never;
  const ticket = { id: 4, type: 'ticket' as const, difficulty: 0.9, size: 'small' as const, clarity: 1, kind: 'feature' as const };
  const release = { id: 4, type: 'release' as const, changes: [{}, {}, {}] } as never;

  test('attempt is a change\'s run, changes is a release\'s size, and both are 0 for anything else', () => {
    expect(FACTS.attempt!(change(3))).toBe(3);
    expect(FACTS.attempt!(ticket)).toBe(0);
    expect(FACTS.attempt!(release)).toBe(0);
    expect(FACTS.changes!(release)).toBe(3);
    expect(FACTS.changes!(ticket)).toBe(0);
    expect(FACTS.changes!(change(1))).toBe(0);
    expect(meets(change(2), { fact: 'attempt', test: 'at least', value: 2 })).toBe(true);
    expect(meets(change(1), { fact: 'attempt', test: 'at least', value: 2 })).toBe(false);
    expect(meets(release, { fact: 'changes', test: 'below', value: 3 })).toBe(false);
  });

  test('no condition may ask about the hidden truth', () => {
    for (const hidden of ['difficulty', 'correctness', 'fit', 'operability', 'maintainability', 'quality', 'need']) expect(isFact(hidden)).toBe(false);
  });
});

describe('ticket router and change router', () => {
  /** Fixture 1 makes 10 items, one every 2 minutes, into router 3; fixture 2 makes one item at minute 15 and a tap on it feeds the router's `select`. */
  function switched(router: string, item: number, tap: boolean): Run {
    const kind = item === 0 ? 'tickets' : 'changes';
    const run = openRun(new Run(RULES, 1));
    const commands: Command[] = [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'fixture', x: 0, y: 160 },
      { type: 'place', kind: router, x: 240, y: 0 },
      ...(item === 0 ? [] : ([{ type: 'set', id: 1, setting: 'item', value: item }] as const)),
      { type: 'set', id: 1, setting: 'every', value: 2 },
      { type: 'set', id: 1, setting: 'count', value: 10 },
      ...(item === 0 ? [] : ([{ type: 'set', id: 2, setting: 'item', value: item }] as const)),
      { type: 'set', id: 2, setting: 'every', value: 15 },
      { type: 'set', id: 2, setting: 'count', value: 1 },
      { type: 'wire', from: 1, fromPort: kind, to: 3, toPort: 'in' },
      ...(tap ? [{ type: 'tap', on: 'part', target: 2, to: 3, toPort: 'select' } as const] : []),
    ];
    for (const c of commands) expect(run.submit(c)).toBe(true);
    while (run.world.t < 60) run.step();
    return run;
  }
  const at = (run: Run, port: string) => run.world.stations.get(3)!.outlets.get(port)!.items;

  for (const [router, item] of [['change router', 1], ['ticket router', 0]] as const) {
    test(`a ${router} sends work out of b while select reads 1 or more, else out of a`, () => {
      const run = switched(router, item, true);
      const [a, b] = [at(run, 'a'), at(run, 'b')];
      expect(a.length).toBeGreaterThan(0);
      expect(b.length).toBeGreaterThan(0);
      expect(a.length + b.length).toBe(10);
      expect(Math.max(...a)).toBeLessThan(Math.min(...b));
    });

    test(`a ${router} with nothing on select sends everything out of a`, () => {
      const run = switched(router, item, false);
      expect(at(run, 'a')).toHaveLength(10);
      expect(at(run, 'b')).toHaveLength(0);
    });
  }

  test('a row that switches needs a select input and two outputs that carry what it takes', () => {
    const ports = RULES.parts.get('change router')!.ports;
    expect(() => checkRow(partRow({ kind: 'bad', role: 'controller', switches: true, ports: ports.filter(p => p.name !== 'select') }))).toThrow();
    expect(() => checkRow(partRow({ kind: 'bad', role: 'controller', switches: true, ports: ports.map(p => (p.name === 'b' ? { ...p, carries: 'ticket' as const } : p)) }))).toThrow();
  });
});

describe('two-strikes', () => {
  test('a change a gate fails twice is held at the router and never runs a third time', () => {
    const struck = play(RULES, { layout: layout('two-strikes'), bot: idle, days: 30, seed: 1 });
    expect(line(struck.lines, 'third attempts')).toBe('0');
    expect(struck.replayMatches).toBe(true);
    const looped = play(RULES, { layout: layout('loop'), bot: idle, days: 30, seed: 1 });
    expect(Number(line(looped.lines, 'third attempts'))).toBeGreaterThan(0);
    const run = runOf(layout('two-strikes').inputs, 30);
    const pen = run.world.stations.get(5)!;
    expect(pen.outlets.get('a')!.items.length).toBeGreaterThan(0);
    for (const id of pen.outlets.get('a')!.items) expect(FACTS.attempt!(run.world.items.get(id)!)).toBe(2);
  });
});

describe('model router', () => {
  const routed = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'estimated');

  test('an estimate is within the row\'s noise of the truth, and the ticket goes out of hard when the estimate reaches the level', () => {
    const run = runOf(layout('routed-tiers').inputs, 30);
    const { noise } = RULES.parts.get('model router')!.estimates!;
    expect(routed(run)).toHaveLength(90);
    for (const { data } of routed(run)) {
      const truth = (run.world.items.get(data.id as number) as { difficulty: number }).difficulty;
      expect(Math.abs((data.estimate as number) - truth)).toBeLessThanOrEqual(noise + 1e-12);
      expect(data.estimate).toBe(estimate(run.world.seed, noise, data.id as number, data.part as number, truth));
      expect(data.port).toBe((data.estimate as number) >= 0.5 ? 'hard' : 'easy');
    }
  });

  test('every ticket bills the row\'s tokens, and a level of 0 sends every ticket out of hard', () => {
    const run = runOf([...layout('routed-tiers').inputs, { type: 'set', id: 4, setting: 'level', value: 0 }], 30);
    const bills = run.world.log.events.filter(e => e.kind === 'cost' && e.data.source === 'model router');
    expect(bills).toHaveLength(90);
    for (const bill of bills) expect(bill.data.amount).toBe(RULES.parts.get('model router')!.cost);
    expect(routed(run).every(e => e.data.port === 'hard')).toBe(true);
  });

  test('a ticket whose estimate and truth fall on different sides of the level is counted as misrouted, in the summary and not the seen lines', () => {
    const result = play(RULES, { layout: layout('routed-tiers'), bot: idle, days: 30, seed: 1 });
    const [easy, hard] = line(result.lines, 'routed').split(' ').map(Number);
    expect(easy).toBeGreaterThan(0);
    expect(hard).toBeGreaterThan(0);
    expect(easy! + hard!).toBe(90);
    expect(Number(line(result.lines, 'misrouted'))).toBeGreaterThan(0);
    const seen = play(RULES, { layout: layout('routed-tiers'), bot: idle, days: 30, seed: 1, seen: true });
    expect(seen.lines.some(l => l.startsWith('misrouted:'))).toBe(false);
  });

  /** The three fixtures of `routed-tiers` feeding one worker of `kind` directly, in place of the router: the same tickets. */
  function alone(kind: string): Run {
    const inputs = layout('routed-tiers').inputs;
    const fixtures = inputs.filter(c => c.type === 'place' && c.kind === 'fixture');
    const feeds = inputs.filter(c => c.type === 'set');
    expect(fixtures).toHaveLength(3);
    return runOf(
      [
        { type: 'open' },
        ...fixtures,
        { type: 'place', kind, x: 480, y: 80 },
        ...feeds,
        ...[1, 2, 3].map(from => ({ type: 'wire', from, fromPort: 'tickets', to: 4, toPort: 'tickets' }) as const),
      ],
      30,
    );
  }
  const tokens = (run: Run) => run.world.log.events.filter(e => e.kind === 'cost' && e.data.account === 'tokens').reduce((sum, e) => sum + (e.data.amount as number), 0);
  const hardDefects = (run: Run) =>
    String(readings(run.world).find(r => r.key === 'hidden defects, hard tickets')!.value)
      .split(' ')
      .map(Number)
      .reduce((a, b) => a + b, 0);

  test('on the same tickets it spends fewer tokens than worker top alone and leaves fewer hidden defects on hard tickets than worker cheap alone', () => {
    const routedRun = runOf(layout('routed-tiers').inputs, 30);
    const top = alone('worker top');
    const cheap = alone('worker cheap');
    expect(top.world.log.events.filter(e => e.kind === 'run')).toHaveLength(90);
    expect(cheap.world.log.events.filter(e => e.kind === 'run')).toHaveLength(90);
    expect(tokens(routedRun)).toBeLessThan(tokens(top));
    expect(hardDefects(routedRun)).toBeLessThan(hardDefects(cheap));
  });
});
