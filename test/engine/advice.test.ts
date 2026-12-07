import { describe, expect, test } from 'bun:test';
import { ADVISE, lifted, TIER } from '../../src/engine/advice';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { loopOn } from '../../src/engine/layouts/unadvised-cheap';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { ACTS } from '../../src/engine/acts';
import { SYSTEMS } from '../../src/engine/systems';

const DAY = CLOCK.minutesPerDay;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const numbers = (value: unknown) => String(value).split(' ').map(Number);
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

function ran(inputs: readonly Command[], days: number, seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const command of inputs) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}
/** Turns the deck off, so no outside event plants a defect in one run and not in the run it is paired with. */
const QUIET: Command = { type: 'deck', dealt: false };
const quiet = (name: string) => [...layout(name).inputs, QUIET];
const layoutRun = (name: string, days = 30) => ran(quiet(name), days);
const runEvents = (run: Run) => run.world.log.events.filter(e => e.kind === 'run');

describe('the lift', () => {
  test('a run gains a share of the gap between the advisor’s reach and the worker’s, and nothing when there is no gap or no advisor', () => {
    expect(lifted(0.3, 0.9)).toBeCloseTo(0.3 + ADVISE.lift * 0.6, 12);
    expect(lifted(0.6, 0.9)).toBeCloseTo(0.6 + ADVISE.lift * 0.3, 12);
    expect(lifted(0.9, 0.9)).toBe(0.9);
    expect(lifted(0.9, 0.3)).toBe(0.9);
    expect(lifted(0.3, 0)).toBe(0.3);
  });
});

describe('the advisor on a cheap worker', () => {
  const bare = layoutRun('unadvised-cheap');
  const advised = layoutRun('advised-cheap');

  test('bills tokens, and leaves fewer hidden defects on hard tickets than the cheap worker alone', () => {
    expect(Number(read(advised)['advisor tokens'])).toBeGreaterThan(0);
    expect(read(bare)['advisor tokens']).toBe(0);
    expect(numbers(read(advised)['hidden defects, hard tickets'])[0]!).toBeLessThan(numbers(read(bare)['hidden defects, hard tickets'])[0]!);
  });

  test('lifts the same run on the same dice, never lowers it, and bills a run once for each advisor', () => {
    // A rework's dice are lifted by the report of the attempt before it, which differs once the first attempt did, so only first attempts pair.
    const first = new Map(runEvents(bare).filter(e => e.data.attempt === 1).map(e => [e.data.id, e]));
    let lifted = 0;
    for (const e of runEvents(advised)) {
      const was = first.get(e.data.id);
      if (!was || e.data.attempt !== 1) continue;
      expect(e.data.difficulty).toBe(was.data.difficulty);
      for (const field of ['correctness', 'fit', 'operability', 'maintainability']) {
        expect(e.data[field] as number).toBeGreaterThanOrEqual(was.data[field] as number);
        if ((e.data[field] as number) > (was.data[field] as number)) lifted += 1;
      }
    }
    for (const e of runEvents(advised)) expect(e.data.advice).toBe(RULES.parts.get('worker top')!.model!.reach);
    expect(lifted).toBeGreaterThan(0);
    const per = ADVISE.tokens * RULES.parts.get('worker top')!.cost;
    const started = advised.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'started' && e.data.part === 2).length;
    expect(Number(read(advised)['advisor tokens'])).toBeCloseTo(per * started, 6);
  });

  test('a cheap advisor on the cheap worker bills and lifts nothing', () => {
    const run = ran([...quiet('advised-cheap'), { type: 'set', id: 5, setting: 'tier', value: 0 }], 10);
    expect(Number(read(run)['advisor tokens'])).toBeGreaterThan(0);
    const alone = layoutRun('unadvised-cheap', 10);
    const key = (e: { data: Record<string, unknown> }) => `${e.data.id}.${e.data.attempt}`;
    const was = new Map(runEvents(alone).map(e => [key(e), e.data.correctness]));
    for (const e of runEvents(run)) {
      expect(e.data.advice).toBe(RULES.parts.get('worker cheap')!.model!.reach);
      if (was.has(key(e))) expect(e.data.correctness).toBe(was.get(key(e)));
    }
  });
});

describe('the advisor on a top worker', () => {
  test('changes no run’s quality and only adds to what the line costs', () => {
    const bare = ran([...loopOn('worker top'), QUIET], 10);
    const advised = layoutRun('advised-top', 10);
    const was = new Map(runEvents(bare).map(e => [`${e.data.id}.${e.data.attempt}`, e]));
    let same = 0;
    for (const e of runEvents(advised)) {
      const before = was.get(`${e.data.id}.${e.data.attempt}`);
      if (!before) continue;
      same += 1;
      for (const field of ['correctness', 'fit', 'operability', 'maintainability']) expect(e.data[field]).toBe(before.data[field]);
    }
    expect(same).toBeGreaterThan(0);
    expect(Number(read(advised)['advisor tokens'])).toBeGreaterThan(0);
    expect(advised.world.money.tokens).toBeGreaterThan(bare.world.money.tokens);
    expect(bare.world.log.events.some(e => e.kind === 'run' && e.data.advice !== undefined)).toBe(false);
  });
});

describe('the advisor row', () => {
  const advisor = RULES.parts.get('advisor')!;
  const advises = (spec: Partial<typeof advisor>) => partRow({ ...advisor, ...spec });

  test('a worker that rolls changes lists an advice input and nothing else does', () => {
    for (const row of PARTS) {
      expect(row.ports.some(p => p.dir === 'in' && p.name === 'advice')).toBe(row.role === 'worker' && row.model !== null && row.refines === null && !row.plans && !row.gardens && row.answers === null);
    }
  });

  test('the row is a controller with one signal output and a tier setting, and a bad row is refused', () => {
    expect(() => checkRow(advisor)).not.toThrow();
    expect(() => checkRow(advises({ role: 'gate' }))).toThrow('controller');
    expect(() => checkRow(advises({ ports: [] }))).toThrow('one signal output');
    expect(() => checkRow(advises({ settings: [] }))).toThrow('tier setting');
    expect(() => checkRow(advises({ settings: [{ ...TIER, options: ['cheap', 'top'], max: 1, value: 1 }] }))).toThrow('picking one of');
    expect(() => checkRow(advises({ advises: false }))).toThrow('only a part that advises');
    expect(() => checkRow(partRow({ kind: 'k', role: 'controller', ports: [{ name: 'advice', dir: 'in', carries: 'signal', queue: 1 }] }))).toThrow('only a part with a model has an advice input');
  });

  test('every tier an advisor may name is the tier of some worker', () => {
    expect(() => makeRules({ parts: PARTS.filter(p => p.model?.tier !== 'mid'), systems: SYSTEMS, acts: ACTS })).toThrow('mid');
  });

  test('a run reports the tokens advisors billed, and the line is there before any is billed', () => {
    expect(readings(new Run(RULES, 1).world).some(r => r.key === 'advisor tokens')).toBe(true);
  });
});
