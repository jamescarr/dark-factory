import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import type { Command } from '../../src/engine/input';
import { QUALITY, type Change, type Quality } from '../../src/engine/item';
import { look } from '../../src/engine/lens';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, passPorts, type PartRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { flow } from '../../src/engine/systems/flow';

const idle = BOTS.find(b => b.name === 'idle')!;

function summary(layout: string, seed: number, days = 3): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: LAYOUTS.find(l => l.name === layout)!, bot: idle, days, seed });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

describe('gates on the headless layouts', () => {
  test('two gates on one lens catch exactly what one catches, at twice the cost', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const once = summary('gate-once', seed);
      const twice = summary('gate-twice', seed);
      expect(Number(once.caught)).toBeGreaterThan(0);
      expect(twice.caught).toBe(once.caught);
      expect(Number(once['gate cost'])).toBeGreaterThan(0);
      expect(Number(twice['gate cost'])).toBe(2 * Number(once['gate cost']));
    }
  });

  test('two gates on different lenses catch more', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      expect(Number(summary('gate-two-lenses', seed).caught)).toBeGreaterThan(Number(summary('gate-once', seed).caught));
    }
  });

  test('the second gate on a lens fails the same changes for the same faults and adds nothing', () => {
    const run = new Run(RULES, 1);
    for (const c of LAYOUTS.find(l => l.name === 'gate-twice')!.inputs) expect(run.submit(c)).toBe(true);
    while (run.world.t < 3 * 1440) run.step();
    const caught = (part: number) =>
      run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'caught' && e.data.part === part).map(e => ({ ...e.data, part: 0 }));
    expect(caught(3)).toEqual(caught(2));
    expect(caught(2).length).toBeGreaterThan(0);
  });
});

/** A gate that sees `fields` with certainty on its own lens and nothing else. */
function sharp(kind: string, lens: string, fields: readonly (keyof Quality)[], precision: number, falsePositiveRate = 0): PartRow {
  return partRow({
    kind,
    role: 'gate',
    ports: passPorts('change', 4, true),
    capacity: 1,
    time: 2,
    cost: 1,
    lens,
    catchRates: Object.fromEntries(QUALITY.map(f => [f, fields.includes(f) ? 1 : 0])) as unknown as Quality,
    falsePositiveRate,
    precision,
  });
}

const fixture = RULES.parts.get('fixture')!;
const merger = { ...RULES.parts.get('merge')!, unlock: '' };
const place = (kind: string, y = 0): Command => ({ type: 'place', kind, x: 0, y });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });
const stream = (count: number, quality: Partial<Quality>): Command[] => [
  place('fixture'),
  { type: 'set', id: 1, setting: 'item', value: 1 },
  { type: 'set', id: 1, setting: 'every', value: 5 },
  { type: 'set', id: 1, setting: 'count', value: count },
  ...Object.entries(quality).map(([setting, value]): Command => ({ type: 'set', id: 1, setting, value })),
];

function build(parts: PartRow[], commands: Command[]): Run {
  const run = new Run(makeRules({ parts: [fixture, merger, ...parts], systems: [flow], acts: [] }), 1);
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

const advance = (run: Run, minutes: number) => {
  for (let i = 0; i < minutes; i++) run.step();
};
const changes = (run: Run) => [...run.world.items.values()].filter((i): i is Change => i.type === 'change');
const held = (run: Run, part: number, port: string) => run.world.stations.get(part)!.outlets.get(port)!.items.length;
const read = (run: Run, key: string) => flow.readings!(run.world, run.world.state[0] as never).find(r => r.key === key)!.value;

describe('a caught change', () => {
  test('leaves by failed with a report naming what was caught, at the gate’s precision; a clean change leaves by done', () => {
    const a = sharp('a', 'lens a', ['correctness'], 0.7);
    const run = build([a], [...stream(2, { correctness: 0.2 }), place('a'), wire(1, 'changes', 2, 'in')]);
    advance(run, 40);
    expect(held(run, 2, 'failed')).toBe(2);
    expect(held(run, 2, 'done')).toBe(0);
    for (const change of changes(run)) expect(change.report).toEqual({ attempt: 1, precision: 0.7, fields: ['correctness'], gates: [2] });

    const clean = build([a], [...stream(2, {}), place('a'), wire(1, 'changes', 2, 'in')]);
    advance(clean, 40);
    expect(held(clean, 2, 'done')).toBe(2);
    expect(held(clean, 2, 'failed')).toBe(0);
    for (const change of changes(clean)) expect(change.report).toBeNull();
  });

  test('a gate cannot see a field that is not defective, however high its rate', () => {
    const a = sharp('a', 'lens a', QUALITY, 1);
    const run = build([a], [...stream(3, { correctness: 0.5, fit: 0.95 }), place('a'), wire(1, 'changes', 2, 'in')]);
    advance(run, 40);
    expect(held(run, 2, 'done')).toBe(3);
  });

  test('gates on different lenses add what they saw: the fields join and the better precision stands, and it counts once', () => {
    const a = sharp('a', 'lens a', ['correctness'], 0.4);
    const b = sharp('b', 'lens b', ['fit'], 0.8);
    const run = build(
      [a, b],
      [...stream(3, { correctness: 0.1, fit: 0.1 }), place('a'), place('b'), wire(1, 'changes', 2, 'in'), wire(2, 'failed', 3, 'in'), wire(2, 'done', 3, 'in')],
    );
    advance(run, 80);
    expect(held(run, 3, 'failed')).toBe(3);
    for (const change of changes(run)) expect(change.report).toEqual({ attempt: 1, precision: 0.8, fields: ['correctness', 'fit'], gates: [2, 3] });
    expect(read(run, 'caught')).toBe(3);
    expect(read(run, 'gate cost')).toBe(6);
  });

  test('a lens failing a change it caught nothing in is a false positive: failed, an empty report, not counted as caught', () => {
    const a = sharp('a', 'lens a', [], 0.5, 1);
    const run = build([a], [...stream(2, {}), place('a'), wire(1, 'changes', 2, 'in')]);
    advance(run, 40);
    expect(held(run, 2, 'failed')).toBe(2);
    for (const change of changes(run)) expect(change.report).toEqual({ attempt: 1, precision: 0.5, fields: [], gates: [2] });
    expect(read(run, 'caught')).toBe(0);
    expect(read(run, 'false positives')).toBe(2);
  });
});

describe('looks', () => {
  const seed = 7;
  const change = (id: number, attempt = 1, quality: Partial<Quality> = {}): Change => ({
    id,
    type: 'change',
    quality: { correctness: 0.2, fit: 0.2, operability: 0.2, maintainability: 0.9, ...quality },
    difficulty: 0.5,
    size: 'small',
    clarity: 1,
    kind: 'feature',
    attempt,
    report: null,
    merged: false,
  });
  const rates = (v: number): Quality => ({ correctness: v, fit: v, operability: v, maintainability: v });
  const ids = Array.from({ length: 300 }, (_, i) => i + 1);

  test('a look is fixed by seed, lens, item and attempt', () => {
    const at = (lens: string, id: number, attempt: number, s = seed) => look(s, lens, rates(0.5), 0.5, change(id, attempt));
    expect(ids.map(id => at('x', id, 1))).toEqual(ids.map(id => at('x', id, 1)));
    expect(ids.map(id => at('x', id, 1))).not.toEqual(ids.map(id => at('y', id, 1)));
    expect(ids.map(id => at('x', id, 1))).not.toEqual(ids.map(id => at('x', id, 2)));
    expect(ids.map(id => at('x', id, 1))).not.toEqual(ids.map(id => at('x', id, 1, seed + 1)));
  });

  test('a higher rate on the same lens catches everything a lower one does, and a false positive rate likewise', () => {
    let more = 0;
    for (const id of ids) {
      const low = look(seed, 'x', rates(0.3), 0.2, change(id));
      const high = look(seed, 'x', rates(0.6), 0.4, change(id));
      for (const field of low.fields) expect(high.fields).toContain(field);
      if (low.falsePositive) expect(high.falsePositive || high.fields.length > 0).toBe(true);
      if (high.fields.length > low.fields.length) more += 1;
    }
    expect(more).toBeGreaterThan(0);
  });

  test('rates of 0 and 1 are sure things, and the false positive draw is its own', () => {
    for (const id of ids.slice(0, 50)) {
      expect(look(seed, 'x', rates(0), 0, change(id))).toEqual({ fields: [], falsePositive: false });
      expect(look(seed, 'x', rates(1), 0, change(id)).fields).toEqual(['correctness', 'fit', 'operability']);
      expect(look(seed, 'x', rates(0), 1, change(id))).toEqual({ fields: [], falsePositive: true });
      expect(look(seed, 'x', rates(1), 1, change(id)).falsePositive).toBe(false);
    }
  });
});

describe('merge', () => {
  test('merges a change once, counts it, and a looping change is not merged again', () => {
    const run = build([], [...stream(1, {}), place('merge'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 2, 'in')]);
    advance(run, 100);
    expect(read(run, 'merged')).toBe(1);
    expect(changes(run)[0]!.merged).toBe(true);
    expect(run.world.log.events.filter(e => e.data.op === 'merged').length).toBe(1);
    expect(run.world.log.events.filter(e => e.data.op === 'started').length).toBeGreaterThan(10);
  });

  test('takes what a gate passes, and what the gate failed stays unmerged', () => {
    const a = sharp('a', 'lens a', ['correctness'], 0.7);
    const run = build([a], [...stream(4, { correctness: 0.2 }), place('a'), place('merge'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 3, 'in')]);
    advance(run, 100);
    expect(read(run, 'merged')).toBe(0);
    expect(held(run, 2, 'failed')).toBe(4);

    const clean = build([a], [...stream(4, {}), place('a'), place('merge'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 3, 'in')]);
    advance(clean, 100);
    expect(read(clean, 'merged')).toBe(4);
    expect(changes(clean).every(c => c.merged)).toBe(true);
  });
});

describe('rows', () => {
  test('a gate with a lens must have a failed port, and rates and precision are chances', () => {
    expect(() => checkRow(partRow({ kind: 'g', role: 'gate', lens: 'x', ports: passPorts('change', 1, false) }))).toThrow('a gate with a lens has a failed port');
    expect(() => checkRow(partRow({ kind: 'g', role: 'gate', lens: 'x', ports: passPorts('change', 1, true) }))).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'g', role: 'gate', precision: 1.5 }))).toThrow('precision is between 0 and 1');
    expect(() => checkRow(partRow({ kind: 'g', role: 'gate', falsePositiveRate: -0.1 }))).toThrow('false positive rate');
    expect(() =>
      checkRow(partRow({ kind: 'g', role: 'gate', catchRates: { correctness: 0.5, fit: 2, operability: 0, maintainability: 0 } })),
    ).toThrow('fit catch rate');
  });

  test('every catalog gate has a lens, merge and drop have none, and each lens is one the catalog names', () => {
    const gates = [...RULES.parts.values()].filter(r => r.role === 'gate' && !r.merges && !r.drops);
    expect(gates.map(r => r.lens).sort()).toEqual(['evaluator', 'guardrail', 'holdout', 'integration suite', 'lint', 'model', 'queue', 'staging', 'twin', 'unit tests']);
    expect(RULES.parts.get('merge')).toMatchObject({ merges: true, lens: null });
  });
});

describe('replay', () => {
  test('a gated run replays from its saved text to the same digest', () => {
    const run = new Run(RULES, 3);
    for (const c of LAYOUTS.find(l => l.name === 'gate-two-lenses')!.inputs) run.submit(c);
    advance(run, 2000);
    const again = restore(RULES, parseSave(JSON.stringify(run.save()))!)!;
    expect(again.digest).toBe(run.digest);
    expect(changes(again).map(c => c.report)).toEqual(changes(run).map(c => c.report));
  });
});
