import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { burdenOf, DEBT_TUNING } from '../../src/engine/debt';
import type { Command } from '../../src/engine/input';
import { KINDS, QUALITY, defective, type Change } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { roll, terms } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';
import { tiersOf } from '../../src/engine/versions';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const idle = BOTS.find(b => b.name === 'idle')!;
const row = (kind: string) => RULES.parts.get(kind)!;
const debtOf = (run: Run) => readings(run.world).find(r => r.key === 'debt')?.value;
const line = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

function stepTo(run: Run, minute: number): void {
  while (run.world.t < minute && run.world.ended === null) run.step();
}

/** A fixture, placed as part `id`, that makes `count` merged changes of `kind` with this maintainability. */
function changes(id: number, count: number, maintainability: number, kind = 'feature'): Command[] {
  const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
  return [
    { type: 'place', kind: 'fixture', x: 0, y: id * 160 },
    set('item', 1),
    set('count', count),
    set('every', 10),
    set('merged', 1),
    ...(maintainability === 1 ? [] : [set('maintainability', maintainability)]),
    ...(kind === 'feature' ? [] : [set('kind', KINDS.indexOf(kind as (typeof KINDS)[number]))]),
  ];
}

describe('what adds debt', () => {
  test('each merged change with a maintainability defect adds some, and a clean one adds none', () => {
    const dirty = openRun(new Run(RULES, 1));
    submit(dirty, changes(1, 4, 0.2));
    stepTo(dirty, 200);
    expect(debtOf(dirty)).toBe(4 * DEBT_TUNING.perDefect);

    const clean = openRun(new Run(RULES, 1));
    submit(clean, changes(1, 4, 1));
    stepTo(clean, 200);
    expect(debtOf(clean)).toBe(0);
  });

  test('a defect in any other field adds none', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [...changes(1, 3, 1), { type: 'set', id: 1, setting: 'operability', value: 0.1 }, { type: 'set', id: 1, setting: 'fit', value: 0.1 }]);
    stepTo(run, 200);
    expect(debtOf(run)).toBe(0);
  });
});

describe('what a shipped debt change does', () => {
  // Debt builds from merged changes that carry a defect; a debt change then goes live in the release with them.
  function shipped(kind: string): Run {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'deck', dealt: false },
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id: 1, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
      ...changes(3, DEBT_TUNING.paidByTicket + 3, 0.2),
      { type: 'wire', from: 3, fromPort: 'changes', to: 1, toPort: 'in' },
      ...changes(4, 1, 1, kind),
      { type: 'set', id: 4, setting: 'every', value: 100 },
      { type: 'wire', from: 4, fromPort: 'changes', to: 1, toPort: 'in' },
    ]);
    stepTo(run, 2 * DAY);
    return run;
  }

  test('pays some down when it goes live, and a feature change pays none', () => {
    const built = (DEBT_TUNING.paidByTicket + 3) * DEBT_TUNING.perDefect;
    expect(debtOf(shipped('feature'))).toBe(built);
    expect(debtOf(shipped('debt'))).toBe(built - DEBT_TUNING.paidByTicket);
  });
});

describe('what debt costs a run', () => {
  const mid = row('worker mid');

  test('its tokens grow with the debt it carries, and its minutes do not', () => {
    const none = terms(mid, 1, 0, 100, 'small', burdenOf(0));
    const some = terms(mid, 1, 0, 100, 'small', burdenOf(200));
    expect(burdenOf(0)).toBe(1);
    expect(some.tokens).toBeGreaterThan(none.tokens);
    expect(some.minutes).toBe(none.minutes);
    const tests = row('unit tests');
    expect(terms(tests, 1, 0, 100, 'small', burdenOf(200))).toEqual(terms(tests, 1, 0, 100, 'small', burdenOf(0)));
  });

  test('every field of a run lands lower, so more of them are hidden defects, on the same dice', () => {
    const count = (burden: number) => {
      let defects = 0;
      for (let item = 1; item <= 300; item++) {
        const quality = roll(1, mid.model!, { item, attempt: 1, difficulty: 0.5, effort: 1, clarity: 1, burden });
        const bare = roll(1, mid.model!, { item, attempt: 1, difficulty: 0.5, effort: 1, clarity: 1 });
        for (const field of QUALITY) {
          expect(quality[field]).toBeLessThanOrEqual(bare[field]);
          if (defective(quality, field)) defects += 1;
        }
      }
      return defects;
    };
    expect(count(burdenOf(400))).toBeGreaterThan(count(1));
  });
});

describe('the doc gardener', () => {
  /** A fixture's merged defects build debt; a doc gardener, `every` minutes apart, sends its changes to a merge. */
  function gardened(every: number, tank?: number): Run {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'merge', x: 480, y: 0 },
      ...changes(2, 6, 0.2),
      { type: 'place', kind: 'doc gardener', x: 240, y: 0 },
      { type: 'set', id: 3, setting: 'every', value: every },
      ...(tank === undefined ? [] : [{ type: 'set' as const, id: 3, setting: 'tank', value: tank }]),
      { type: 'wire', from: 3, fromPort: 'done', to: 1, toPort: 'in' },
    ]);
    stepTo(run, 3 * DAY);
    return run;
  }
  const passes = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'made' && e.data.gardened === true);

  test('writes one small ticket of its own each time its setting says, and each merged change pays debt down', () => {
    const run = gardened(DAY);
    const made = passes(run);
    expect(made.map(e => Math.floor(e.t / DAY))).toEqual([1, 2, 3].slice(0, made.length));
    expect(made.length).toBeGreaterThanOrEqual(2);
    for (const e of made) expect(e.data).toMatchObject({ type: 'ticket', kind: 'debt', size: 'small', part: 3 });
    const mine = [...run.world.items.values()].filter((i): i is Change => i.type === 'change' && i.gardened === true);
    expect(mine.length).toBeGreaterThanOrEqual(2);
    const merged = mine.filter(c => c.merged);
    expect(merged.length).toBeGreaterThanOrEqual(1);
    const own = merged.filter(c => defective(c.quality, 'maintainability')).length;
    const debt = Math.max(0, 6 * DEBT_TUNING.perDefect + own * DEBT_TUNING.perDefect - merged.length * DEBT_TUNING.paidByGardener);
    expect(debtOf(run)).toBeLessThan(6 * DEBT_TUNING.perDefect);
    expect(debtOf(run)).toBe(debt);
  });

  test('a gardener that cannot pay for a pass leaves no ticket behind', () => {
    const run = gardened(DAY, 0);
    expect(passes(run)).toHaveLength(0);
    expect([...run.world.items.values()].some(i => i.type === 'ticket')).toBe(false);
    expect(debtOf(run)).toBe(6 * DEBT_TUNING.perDefect);
  });

  test('is not a tier of the model market', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [{ type: 'place', kind: 'doc gardener', x: 0, y: 0 }]);
    expect(tiersOf(run.world).map(t => t.tier)).not.toContain('gardener');
  });
});

describe('a gardened loop', () => {
  const loop = (name: string) => play(RULES, { layout: LAYOUTS.find(l => l.name === name)!, bot: idle, days: 90, seed: 1 });

  test('ends with less debt and cheaper runs than the same loop with no gardener', () => {
    const plain = loop('loop');
    const gardened = loop('loop-gardened');
    expect(gardened.replayMatches).toBe(true);
    expect(Number(line(gardened.lines, 'debt'))).toBeLessThan(Number(line(plain.lines, 'debt')));
    const [first, second] = [plain, gardened].map(r => line(r.lines, 'tokens per run by month').split(', ').map(Number));
    expect(second![0]).toBeLessThan(first![0]!);
    expect(second![1]).toBeLessThan(first![1]!);
  });
});
