import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CODEBASE, contextOf, overrun } from '../../src/engine/codebase';
import { makeTicket } from '../../src/engine/acts/write-ticket';
import { refusal, type Command } from '../../src/engine/input';
import { QUALITY, SIZES, type Size } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { REASONS } from '../../src/engine/reasons';
import { readings } from '../../src/engine/readings';
import { roll, terms } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const idle = BOTS.find(b => b.name === 'idle')!;
const read = (run: Run, key: string) => readings(run.world).find(r => r.key === key)?.value;

/** A fixture that makes `count` changes of `size`, each merged the minute it is made. */
function merged(size: Size, count: number): Run {
  const run = openRun(new Run(RULES, 1));
  const commands: Command[] = [
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'merged', value: 1 },
    { type: 'set', id: 1, setting: 'every', value: 10 },
    { type: 'set', id: 1, setting: 'count', value: count },
    ...(size === 'small' ? [] : [{ type: 'set' as const, id: 1, setting: 'size', value: SIZES.indexOf(size) }]),
  ];
  for (const command of commands) expect(run.submit(command)).toBe(true);
  while (run.world.t < 10 * count + 20) run.step();
  return run;
}

describe('the size of a ticket', () => {
  test('is small unless the act names another, and an act that names none of the three is refused', () => {
    const run = openRun(new Run(RULES, 1));
    const sizeOf = (args: Record<string, string>) => {
      const item = run.world.items.get(makeTicket(run.world, args))!;
      return item.type === 'ticket' ? item.size : null;
    };
    expect(sizeOf({})).toBe('small');
    expect(sizeOf({ size: 'large' })).toBe('large');
    expect(sizeOf({ size: 'medium' })).toBe('medium');
    expect(refusal(run.world, { type: 'act', act: 'write ticket', args: { size: 'huge' } })).toBe(REASONS.noSuchSize);
    expect(refusal(run.world, { type: 'act', act: 'write ticket', args: { size: 'large' } })).toBeNull();
  });
});

describe('the codebase', () => {
  test('grows with every merged change by the size of its ticket', () => {
    expect(read(merged('small', 4), 'codebase size')).toBe(4 * CODEBASE.small);
    expect(read(merged('medium', 4), 'codebase size')).toBe(4 * CODEBASE.medium);
    expect(read(merged('large', 4), 'codebase size')).toBe(4 * CODEBASE.large);
    expect(CODEBASE.small).toBeLessThan(CODEBASE.medium);
    expect(CODEBASE.medium).toBeLessThan(CODEBASE.large);
  });

  test('does not grow while nothing is merged', () => {
    const run = openRun(new Run(RULES, 1));
    for (let i = 0; i < 100; i++) run.step();
    expect(read(run, 'codebase size')).toBe(0);
    expect(read(run, 'tokens per run by month')).toBe('0');
  });

  test('makes a run on a model row cost more tokens and more minutes, and leaves a row without one alone', () => {
    const mid = RULES.parts.get('worker mid')!;
    const small = terms(mid, 1, 0, contextOf(0));
    const big = terms(mid, 1, 0, contextOf(4000));
    expect(big.tokens).toBeGreaterThan(small.tokens);
    expect(big.minutes).toBeGreaterThan(small.minutes);
    const tests = RULES.parts.get('unit tests')!;
    expect(terms(tests, 1, 0, contextOf(4000))).toEqual(terms(tests, 1, 0, contextOf(0)));
  });

  test('makes the same loop cost more for each run in its second month than in its first', () => {
    const result = play(RULES, { layout: LAYOUTS.find(l => l.name === 'loop')!, bot: idle, days: 60, seed: 1 });
    const line = result.lines.find(l => l.startsWith('tokens per run by month:'))!;
    const months = line.split(': ')[1]!.split(', ').map(Number);
    expect(months).toHaveLength(2);
    expect(months[1]).toBeGreaterThan(months[0]!);
    expect(result.replayMatches).toBe(true);
  });
});

describe('a run past its ceiling', () => {
  const mid = RULES.parts.get('worker mid')!.model!;
  const run = { item: 3, attempt: 1, difficulty: 0.2, effort: 1, clarity: 1 };
  const total = (context?: number) => QUALITY.reduce((sum, field) => sum + roll(1, mid, { ...run, context })[field], 0);

  test('keeps its quality up to the ceiling and loses it past', () => {
    expect(overrun(mid.context, mid.context)).toBe(0);
    expect(total(mid.context)).toBe(total(undefined));
    expect(total(contextOf(0))).toBe(total(undefined));
    expect(total(mid.context * 1.25)).toBeLessThan(total(mid.context));
    expect(total(mid.context * 1.5)).toBeLessThan(total(mid.context * 1.25));
  });
});
