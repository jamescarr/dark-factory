import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { DEFECT, QUALITY } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { EFFORT, ROLL, roll, terms } from '../../src/engine/roll';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const HARD = 0.9;
const EASY = 0.2;
const idle = BOTS.find(b => b.name === 'idle')!;

/** Fixture 1 feeds tickets of one difficulty to worker 2 of `kind`, one every 100 minutes. */
function lane(kind: string, difficulty: number, count: number, effort = 1): Run {
  const run = openRun(new Run(RULES, 1));
  const commands: Command[] = [
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind, x: 100, y: 0 },
    { type: 'set', id: 1, setting: 'difficulty', value: difficulty },
    { type: 'set', id: 1, setting: 'every', value: 100 },
    { type: 'set', id: 1, setting: 'count', value: count },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
  ];
  if (effort !== EFFORT.value) commands.push({ type: 'set', id: 2, setting: 'effort', value: effort });
  for (const c of commands) expect(run.submit(c)).toBe(true);
  while (run.world.t < 100 * count + 200) run.step();
  return run;
}

/** What workers billed: the ledger's own overhead is not theirs. */
const tokenBills = (run: Run) => run.world.log.events.filter(e => e.kind === 'cost' && e.data.account === 'tokens');
const runsOf = (run: Run) => run.world.log.events.filter(e => e.kind === 'run');
const fields = (run: Run) => runsOf(run).flatMap(e => QUALITY.map(f => e.data[f] as number));
const defects = (values: number[]) => values.filter(v => v < DEFECT.below).length;
const range = (values: number[]) => Math.max(...values) - Math.min(...values);

describe('the tiers layout', () => {
  test('hidden defects on hard tickets fall from the cheap tier to the top, on every seed', () => {
    const layout = LAYOUTS.find(l => l.name === 'tiers')!;
    for (const seed of [1, 2, 3, 4, 5]) {
      const result = play(RULES, { layout, bot: idle, days: 5, seed });
      const line = result.lines.find(l => l.startsWith('hidden defects, hard tickets:'))!;
      const [cheap, mid, top] = line.split(': ')[1]!.split(' ').map(Number);
      expect(cheap).toBeGreaterThan(mid!);
      expect(mid).toBeGreaterThan(top!);
      expect(result.lines).toContain('tiers: cheap mid top');
      expect(result.replayMatches).toBe(true);
    }
  });

  test('an empty board shows no run readings', () => {
    const result = play(RULES, { layout: LAYOUTS.find(l => l.name === 'empty')!, bot: idle, days: 2, seed: 1 });
    expect(result.lines.some(l => l.startsWith('hidden defects') || l.startsWith('runs:') || l.startsWith('tiers:'))).toBe(false);
  });
});

describe('the tiers on the same tickets', () => {
  test('on hard tickets the top tier is no worse in any field and leaves fewer defects', () => {
    const cheap = lane('worker cheap', HARD, 30);
    const top = lane('worker top', HARD, 30);
    const [a, b] = [fields(cheap), fields(top)];
    expect(a.length).toBe(120);
    expect(b.every((v, i) => v >= a[i]!)).toBe(true);
    expect(defects(b)).toBeLessThan(defects(a));
  });

  test('on easy tickets every tier gives the same result, so the top tier gains nothing', () => {
    const cheap = fields(lane('worker cheap', EASY, 30));
    expect(fields(lane('worker mid', EASY, 30))).toEqual(cheap);
    expect(fields(lane('worker top', EASY, 30))).toEqual(cheap);
  });
});

describe('effort', () => {
  test('more effort narrows the spread of results', () => {
    const [low, medium, high] = [0, 1, 2].map(effort => range(fields(lane('worker top', EASY, 40, effort))));
    expect(low!).toBeGreaterThan(medium!);
    expect(medium!).toBeGreaterThan(high!);
  });

  test('more effort costs more time and more tokens', () => {
    const price = (effort: number) => {
      const run = lane('worker mid', EASY, 1, effort);
      const [started] = run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'started');
      const [out] = run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'out');
      const [bill] = tokenBills(run);
      return { minutes: out!.t - started!.t, tokens: bill!.data.amount as number };
    };
    const [low, medium, high] = [0, 1, 2].map(price);
    expect(medium).toEqual({ minutes: 45, tokens: 4 });
    expect(low!.minutes).toBeLessThan(medium!.minutes);
    expect(low!.tokens).toBeLessThan(medium!.tokens);
    expect(high!.minutes).toBeGreaterThan(medium!.minutes);
    expect(high!.tokens).toBeGreaterThan(medium!.tokens);
  });
});

describe('a run', () => {
  test('turns a ticket into a change with the same id and difficulty, and bills its tokens as a cost', () => {
    const run = lane('worker cheap', HARD, 1);
    const item = [...run.world.items.values()][0]!;
    expect(item).toEqual({ id: 1, type: 'change', difficulty: HARD, size: 'small', clarity: 1, kind: 'feature', attempt: 1, report: null, merged: false, quality: expect.any(Object) });
    const bills = tokenBills(run);
    expect(bills.map(b => b.data)).toEqual([{ account: 'tokens', amount: 1, source: 'worker cheap' }]);
  });

  test('no field exceeds the spec clarity, and wiring runs below a hand prompt', () => {
    expect(fields(lane('worker top', EASY, 30)).every(v => v <= ROLL.wiredClarity)).toBe(true);
    const model = RULES.parts.get('worker top')!.model!;
    const same = { item: 3, attempt: 1, difficulty: EASY, effort: 1 };
    const capped = roll(1, model, { ...same, clarity: 0.3 });
    const full = roll(1, model, { ...same, clarity: 1 });
    expect(QUALITY.every(f => capped[f] <= 0.3)).toBe(true);
    expect(QUALITY.some(f => full[f] > 0.3)).toBe(true);
    expect(ROLL.wiredClarity).toBeLessThan(1);
  });

  test('a draw is keyed by seed, item and attempt, and nothing else', () => {
    const model = RULES.parts.get('worker mid')!.model!;
    const base = { item: 3, attempt: 1, difficulty: 0.5, effort: 1, clarity: 1 };
    const quality = roll(1, model, base);
    expect(roll(1, model, base)).toEqual(quality);
    expect(roll(2, model, base)).not.toEqual(quality);
    expect(roll(1, model, { ...base, item: 4 })).not.toEqual(quality);
    expect(roll(1, model, { ...base, attempt: 2 })).not.toEqual(quality);
    // Other tiers, other effort levels and other clarity move a value, never the dice.
    const top = RULES.parts.get('worker top')!.model!;
    expect(QUALITY.every(f => roll(1, top, base)[f] >= quality[f])).toBe(true);
  });

  test('a change worked again is a reroll: same id, the next attempt, its own draws', () => {
    const run = openRun(new Run(RULES, 1));
    const commands: Command[] = [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'worker mid', x: 100, y: 0 },
      { type: 'set', id: 1, setting: 'count', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 1 },
      { type: 'set', id: 1, setting: 'difficulty', value: 0.9 },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
      { type: 'wire', from: 2, fromPort: 'done', to: 2, toPort: 'rework' },
    ];
    for (const c of commands) expect(run.submit(c)).toBe(true);
    while (run.world.t < 500) run.step();
    const events = runsOf(run);
    expect(events.length).toBeGreaterThanOrEqual(5);
    expect(events.map(e => e.data.attempt)).toEqual(events.map((_, i) => i + 1));
    expect(new Set(events.map(e => e.data.id)).size).toBe(1);
    const model = RULES.parts.get('worker mid')!.model!;
    for (const e of events) {
      const expected = roll(1, model, { item: 1, attempt: e.data.attempt as number, difficulty: 0.9, effort: 1, clarity: ROLL.wiredClarity });
      expect(QUALITY.map(f => e.data[f])).toEqual(QUALITY.map(f => expected[f]));
    }
    expect(new Set(events.map(e => QUALITY.map(f => e.data[f]).join())).size).toBe(events.length);
    expect(run.world.items.size).toBe(1);
  });

  test('a run that is replayed from its save comes out the same', () => {
    const run = lane('worker mid', HARD, 5);
    const again = openRun(new Run(RULES, 1));
    for (const { t, command } of run.inputs) {
      while (again.world.t < t) again.step();
      again.submit(command);
    }
    while (again.world.t < run.world.t) again.step();
    expect(again.digest).toBe(run.digest);
  });
});

describe('rows with a model', () => {
  const ports = [
    { name: 'tickets', dir: 'in' as const, carries: 'ticket' as const, queue: 1 },
    { name: 'done', dir: 'out' as const, carries: 'change' as const },
  ];
  const model = { tier: 'x', reach: 0.5, provider: 'p', context: 100 };

  test('a row that cannot be rolled says why', () => {
    const base = { kind: 'x', role: 'worker' as const, ports, model, settings: [EFFORT] };
    expect(() => checkRow(partRow(base))).not.toThrow();
    expect(() => checkRow(partRow({ ...base, settings: [] }))).toThrow('effort setting');
    expect(() => checkRow(partRow({ ...base, settings: [{ ...EFFORT, max: 3 }] }))).toThrow('effort setting');
    expect(() => checkRow(partRow({ ...base, model: { ...model, reach: 1.5 } }))).toThrow('reaches between 0 and 1');
    expect(() => checkRow(partRow({ ...base, model: { ...model, context: 0 } }))).toThrow('context ceiling');
    expect(() => checkRow(partRow({ ...base, ports: [{ ...ports[0]!, carries: 'release' }, ports[1]!] }))).toThrow('tickets and changes');
    expect(() => checkRow(partRow({ ...base, ports: [ports[0]!, { ...ports[1]!, carries: 'ticket' }] }))).toThrow('changes out of done');
  });

  test('two rows cannot be one tier', () => {
    const a = partRow({ kind: 'a', role: 'worker', ports, model, settings: [EFFORT] });
    const b = partRow({ kind: 'b', role: 'worker', ports, model, settings: [EFFORT] });
    expect(() => makeRules({ parts: [a, b], systems: [], acts: [] })).toThrow('duplicate model tier x');
  });

  test('a row without a model has one price at any effort', () => {
    const plain = partRow({ kind: 'p', role: 'worker', time: 7, cost: 2 });
    expect(terms(plain, 0)).toEqual({ minutes: 7, tokens: 2 });
    expect(terms(plain, 2)).toEqual({ minutes: 7, tokens: 2 });
  });
});
