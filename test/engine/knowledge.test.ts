import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { contextFor } from '../../src/engine/codebase';
import type { Command } from '../../src/engine/input';
import { aidOf, KNOWLEDGE } from '../../src/engine/knowledge';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { roll, terms } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const idle = BOTS.find(b => b.name === 'idle')!;
const row = (kind: string) => RULES.parts.get(kind)!;
const knows = row('knowledge base').knows!;
const freshnessOf = (run: Run) => readings(run.world).find(r => r.key === 'knowledge freshness')?.value;
const line = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
const workIdle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

function stepTo(run: Run, minute: number): void {
  while (run.world.t < minute && run.world.ended === null) run.step();
}

/** A fixture, placed as part `id`, that makes `count` merged changes, ten minutes apart. */
function merges(id: number, count: number): Command[] {
  const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
  return [{ type: 'place', kind: 'fixture', x: 0, y: id * 160 }, set('item', 1), set('count', count), set('every', 10), set('merged', 1)];
}

describe('what knowledge does to a roll', () => {
  const mid = row('worker mid').model!;
  const of = (item: number, aid?: number) => ({ item, attempt: 1, difficulty: 0.5, effort: 1, clarity: 1, aid });

  test('lifts the fit of fresh knowledge, adds nothing at the stale level and lowers it below, and touches no other field', () => {
    expect(aidOf(1, knows)).toBe(knows.lift);
    expect(aidOf(knows.stale, knows)).toBe(0);
    expect(aidOf(0, knows)).toBe(-knows.harm);
    expect(aidOf(0.75, knows)).toBeGreaterThan(0);
    expect(aidOf(0.25, knows)).toBeLessThan(0);
    for (let item = 1; item <= 50; item++) {
      const none = roll(1, mid, of(item));
      const fresh = roll(1, mid, of(item, aidOf(1, knows)));
      const stale = roll(1, mid, of(item, aidOf(0, knows)));
      expect(fresh.fit).toBeGreaterThanOrEqual(none.fit);
      expect(stale.fit).toBeLessThanOrEqual(none.fit);
      for (const field of ['correctness', 'operability', 'maintainability'] as const) {
        expect(fresh[field]).toBe(none[field]);
        expect(stale[field]).toBe(none[field]);
      }
    }
    const defects = (aid: number) => {
      let n = 0;
      for (let item = 1; item <= 400; item++) if (roll(1, mid, of(item, aid)).fit < 0.5) n++;
      return n;
    };
    expect(defects(aidOf(1, knows))).toBeLessThan(defects(0));
    expect(defects(aidOf(0, knows))).toBeGreaterThan(defects(0));
  });
});

describe('the knowledge base row', () => {
  test('is a controller with no ports, and a level strictly between nothing and fresh', () => {
    const base = { kind: 'x', role: 'controller' } as const;
    expect(() => checkRow(row('knowledge base'))).not.toThrow();
    expect(() => checkRow(partRow({ ...base, knows: { ...knows, stale: 1 } }))).toThrow('stale');
    expect(() => checkRow(partRow({ ...base, knows: { ...knows, stale: 0 } }))).toThrow('stale');
    expect(() => checkRow(partRow({ ...base, role: 'gate', knows }))).toThrow('controller');
  });
});

describe('what it costs a run', () => {
  test('a worker begins with more context while one is placed, so a run bills more and takes longer', () => {
    const worker = row('worker mid');
    const run = openRun(new Run(RULES, 1));
    const before = contextFor(run.world, worker);
    submit(run, [{ type: 'place', kind: 'knowledge base', x: 0, y: 0 }]);
    const after = contextFor(run.world, worker);
    expect(after - before).toBe(KNOWLEDGE.context);
    const plain = terms(worker, 1, 0, before);
    const loaded = terms(worker, 1, 0, after);
    expect(loaded.tokens).toBeGreaterThan(plain.tokens);
    expect(loaded.minutes).toBeGreaterThan(plain.minutes);
    expect(contextFor(run.world, row('unit tests'))).toBe(0);
  });
});

describe('freshness', () => {
  test('falls with every merged change while one is placed, and stays put with none placed', () => {
    const placed = openRun(new Run(RULES, 1));
    submit(placed, [{ type: 'place', kind: 'knowledge base', x: 480, y: 0 }, { type: 'place', kind: 'merge', x: 480, y: 160 }, ...merges(3, 7)]);
    submit(placed, [{ type: 'wire', from: 3, fromPort: 'changes', to: 2, toPort: 'in' }]);
    stepTo(placed, 3 * DAY);
    expect(freshnessOf(placed)).toBe(1 - 7 * KNOWLEDGE.perMerge);

    const bare = openRun(new Run(RULES, 1));
    submit(bare, [{ type: 'place', kind: 'merge', x: 480, y: 160 }, ...merges(2, 7)]);
    submit(bare, [{ type: 'wire', from: 2, fromPort: 'changes', to: 1, toPort: 'in' }]);
    stepTo(bare, 3 * DAY);
    expect(freshnessOf(bare)).toBe(1);
  });

  test('the act restores it, and is refused with none placed and when it is already fresh', () => {
    const run = openRun(new Run(RULES, 1));
    const update: Command = { type: 'act', act: 'update knowledge', args: {} };
    expect(run.world.rules.acts.get('update knowledge')!.refuses(run.world, {})).toBe(REASONS.noKnowledgeBase);
    submit(run, [{ type: 'place', kind: 'knowledge base', x: 480, y: 0 }]);
    expect(run.world.rules.acts.get('update knowledge')!.refuses(run.world, {})).toBe(REASONS.knowledgeFresh);
    submit(run, [{ type: 'place', kind: 'merge', x: 480, y: 160 }, ...merges(3, 5), { type: 'wire', from: 3, fromPort: 'changes', to: 2, toPort: 'in' }]);
    stepTo(run, 2 * DAY);
    expect(freshnessOf(run)).toBeLessThan(1);
    submit(run, [update]);
    do run.step();
    while (!workIdle(run));
    expect(freshnessOf(run)).toBe(1);
    expect(run.world.rules.acts.get('update knowledge')!.refuses(run.world, {})).toBe(REASONS.knowledgeFresh);
  });
});

describe('a knowledge loop', () => {
  const funded: Command = { type: 'fund', tank: 'root', amount: 20000 };
  const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
  /** The share of runs with a fit defect, among runs begun while the knowledge was fresher than its level and while it was not. */
  function fitDefects(name: string, days: number): { fresh: number; stale: number } {
    const run = new Run(RULES, 1);
    submit(run, [...layout(name).inputs, funded]);
    stepTo(run, days * DAY);
    let merged = 0;
    const out = { fresh: { defects: 0, runs: 0 }, stale: { defects: 0, runs: 0 } };
    for (const e of run.world.log.events) {
      if (e.kind === 'item' && e.data.op === 'merged') merged += 1;
      if (e.kind !== 'run') continue;
      const bucket = merged * KNOWLEDGE.perMerge >= knows.stale ? out.stale : out.fresh;
      bucket.runs += 1;
      if ((e.data.fit as number) < 0.5) bucket.defects += 1;
    }
    return { fresh: out.fresh.defects / Math.max(1, out.fresh.runs), stale: out.stale.defects / Math.max(1, out.stale.runs) };
  }

  test('fresh knowledge cuts fit defects, and stale knowledge adds them, against the same loop with none', () => {
    const none = fitDefects('loop', 90);
    const left = fitDefects('loop-knowledge', 90);
    expect(left.fresh).toBeLessThan(none.fresh);
    expect(left.stale).toBeGreaterThan(none.stale);
  });

  test('left alone it falls under its row\'s level within 90 days; gardened it stays above', () => {
    const play90 = (name: string) => play(RULES, { layout: layout(name), bot: idle, days: 90, seed: 1 });
    const left = play90('loop-knowledge');
    const gardened = play90('loop-knowledge-gardened');
    expect(left.replayMatches).toBe(true);
    expect(gardened.replayMatches).toBe(true);
    expect(Number(line(left.lines, 'knowledge freshness'))).toBeLessThan(knows.stale);
    expect(Number(line(gardened.lines, 'knowledge freshness'))).toBeGreaterThan(knows.stale);
  });
});
