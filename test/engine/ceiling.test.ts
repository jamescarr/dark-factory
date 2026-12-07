import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CEILING, cold, saved, sessionFor, sessionOf } from '../../src/engine/ceiling';
import { CLOCK } from '../../src/engine/clock';
import { CODEBASE, contextFor } from '../../src/engine/codebase';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { QUALITY } from '../../src/engine/item';
import { roll } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const idle = BOTS.find(b => b.name === 'idle')!;
const row = (kind: string) => RULES.parts.get(kind)!;
const mid = row('worker mid').model!;
const notes = row('notes file');
const compactor = row('context compactor');
const line = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

describe('the context a run carries', () => {
  const small = CODEBASE.base;
  const grown = CODEBASE.base + 100;

  test('a large ticket on a small codebase is under the ceiling and on a grown one it is past', () => {
    expect(sessionOf(small, mid.context, 'large', null, null).past).toBe(false);
    expect(sessionOf(grown, mid.context, 'large', null, null).past).toBe(true);
    expect(sessionOf(grown, mid.context, 'small', null, null).past).toBe(false);
    expect(sessionOf(grown, mid.context, 'large', null, null).context).toBe(grown + CEILING.large);
  });

  test('a notes file splits a medium or large ticket into sessions that stay under the ceiling, for more minutes, and leaves a small ticket alone', () => {
    const plain = sessionOf(grown, mid.context, 'large', null, null);
    const kept = sessionOf(grown, mid.context, 'large', notes, null);
    expect(kept.sessions).toBeGreaterThan(1);
    expect(kept.past).toBe(false);
    expect(kept.context).toBeLessThan(plain.context);
    expect(kept.minutes).toBeGreaterThan(1);
    expect(sessionOf(grown, mid.context, 'medium', notes, null).sessions).toBeLessThan(kept.sessions);
    expect(sessionOf(grown, mid.context, 'small', notes, null)).toEqual(sessionOf(grown, mid.context, 'small', null, null));
  });

  test('a compactor brings a run past the ceiling down to it, and bills for each compaction', () => {
    const plain = sessionOf(grown, mid.context, 'large', null, compactor);
    expect(plain.past).toBe(true);
    expect(plain.compactions).toBe(Math.ceil((grown + CEILING.large) / mid.context) - 1);
    expect(plain.context).toBe(mid.context);
    expect(plain.tokens).toBe(plain.compactions * compactor.compacts!.tokens);
    expect(plain.by).toBe('context compactor');
    const under = sessionOf(small, mid.context, 'large', null, compactor);
    expect(under.compactions).toBe(0);
    expect(under.tokens).toBe(0);
    expect(sessionOf(CODEBASE.base + 1000, mid.context, 'large', null, compactor).compactions).toBeGreaterThan(plain.compactions);
  });

  test('a planner and a part without a model carry none of a ticket\'s context', () => {
    const run = openRun(new Run(RULES, 1));
    const context = contextFor(run.world, row('planner'));
    expect(sessionFor(run.world, row('planner'), 'large').context).toBe(context);
    expect(sessionFor(run.world, row('unit tests'), 'large').past).toBe(false);
  });
});

describe('what a compaction does to a roll', () => {
  const of = (item: number, compactions: number) => ({ item, attempt: 1, difficulty: 0.3, effort: 1, clarity: 1, compactions, loss: 0.3 });

  test('drops a share of correctness, never more than its loss for each one, and touches no other field', () => {
    let kept = 0;
    let lost = 0;
    for (let item = 1; item <= 100; item++) {
      const none = roll(1, mid, of(item, 0));
      const once = roll(1, mid, of(item, 1));
      const twice = roll(1, mid, of(item, 2));
      for (const field of QUALITY) if (field !== 'correctness') expect(once[field]).toBe(none[field]);
      expect(once.correctness).toBeLessThanOrEqual(none.correctness);
      expect(once.correctness).toBeGreaterThanOrEqual(none.correctness * 0.7);
      expect(twice.correctness).toBeLessThanOrEqual(once.correctness);
      kept += once.correctness;
      lost += none.correctness;
    }
    expect(kept).toBeLessThan(lost);
  });

  test('is a draw keyed by the item, the attempt and the compaction, so it replays', () => {
    expect(roll(7, mid, of(3, 2))).toEqual(roll(7, mid, of(3, 2)));
  });
});

describe('the rows', () => {
  const base = { kind: 'x', role: 'controller' } as const;

  test('the notes file and the compactor are controllers with no ports and are valid rows', () => {
    expect(() => checkRow(notes)).not.toThrow();
    expect(() => checkRow(compactor)).not.toThrow();
    expect(notes.rent).toBeGreaterThan(0);
    expect(() => checkRow(partRow({ ...base, role: 'gate', notes: notes.notes }))).toThrow('controller');
    expect(() => checkRow(partRow({ ...base, compacts: { tokens: 0, loss: 0.3 } }))).toThrow('tokens');
    expect(() => checkRow(partRow({ ...base, compacts: { tokens: 8, loss: 1 } }))).toThrow('correctness');
  });
});

describe('the context cache', () => {
  /** A knowledge base, a fixture that merges changes into the codebase, and a worker; the worker last ran at the context it has now. */
  function cached(): { run: Run; worker: number } {
    const run = openRun(new Run(RULES, 1));
    const set = (setting: string, value: number): Command => ({ type: 'set', id: 3, setting, value });
    submit(run, [{ type: 'place', kind: 'knowledge base', x: 0, y: 0 }, { type: 'place', kind: 'merge', x: 0, y: 160 }, { type: 'place', kind: 'fixture', x: 0, y: 320 }, set('item', 1), set('count', 5), set('every', 10), set('merged', 1)]);
    submit(run, [{ type: 'wire', from: 3, fromPort: 'changes', to: 2, toPort: 'in' }, { type: 'place', kind: 'worker mid', x: 240, y: 0 }]);
    while (run.world.t < 2 * DAY) run.step();
    const station = run.world.stations.get(4)!;
    station.lastContext = contextFor(run.world, station.row);
    return { run, worker: 4 };
  }

  test('a context unchanged since the last run saves tokens, a changed one saves none, and a first run saves none', () => {
    const { run, worker } = cached();
    const station = run.world.stations.get(worker)!;
    const context = contextFor(run.world, station.row);
    expect(context).toBeGreaterThan(CODEBASE.base);
    expect(saved(run.world, station, context, 'small', 1)).toBeGreaterThan(0);
    station.lastContext = context - 1;
    expect(saved(run.world, station, context, 'small', 1)).toBe(0);
    station.lastContext = -1;
    expect(saved(run.world, station, context, 'small', 1)).toBe(0);
  });

  test('a run on an empty codebase has nothing beyond it to cache', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [{ type: 'place', kind: 'worker mid', x: 0, y: 0 }]);
    const station = run.world.stations.get(1)!;
    station.lastContext = CODEBASE.base;
    expect(saved(run.world, station, CODEBASE.base, 'small', 1)).toBe(0);
  });

  test('a knowledge update removes the discount for a day', () => {
    const { run, worker } = cached();
    const station = run.world.stations.get(worker)!;
    const context = contextFor(run.world, station.row);
    expect(cold(run.world)).toBe(false);
    submit(run, [{ type: 'act', act: 'update knowledge', args: {} }]);
    do run.step();
    while (run.world.hand.queue.length > 0 || run.world.hand.current !== null);
    const at = run.world.t;
    expect(cold(run.world)).toBe(true);
    station.lastContext = context;
    expect(saved(run.world, station, context, 'small', 1)).toBe(0);
    while (run.world.t < at + CEILING.cold) run.step();
    expect(cold(run.world)).toBe(false);
    expect(saved(run.world, station, context, 'small', 1)).toBeGreaterThan(0);
  });
});

describe('big tickets', () => {
  const SLOW = 60_000;
  const plays = new Map<string, ReturnType<typeof play>>();
  const run = (name: string) => {
    if (!plays.has(name)) plays.set(name, play(RULES, { layout: layout(name), bot: idle, days: 180, seed: 1 }));
    return plays.get(name)!;
  };

  test('go past the ceiling once the codebase has grown, and a notes file keeps every run under it', () => {
    const bare = run('big-tickets');
    const kept = run('big-tickets-notes');
    expect(Number(line(bare.lines, 'runs past the ceiling'))).toBeGreaterThan(0);
    expect(line(bare.lines, 'compactions')).toBe('0');
    expect(line(kept.lines, 'runs past the ceiling')).toBe('0');
    expect(bare.replayMatches).toBe(true);
    expect(kept.replayMatches).toBe(true);
  }, SLOW);

  test('are compacted instead of falling short while a compactor is placed', () => {
    const compacted = run('big-tickets-compacted');
    expect(Number(line(compacted.lines, 'compactions'))).toBeGreaterThan(0);
    expect(compacted.replayMatches).toBe(true);
  }, SLOW);

  test('cost less for each good merge with either part than with neither', () => {
    const cost = (name: string) => Number(line(run(name).lines, 'cost per good merge'));
    expect(cost('big-tickets-notes')).toBeLessThan(cost('big-tickets'));
    expect(cost('big-tickets-compacted')).toBeLessThan(cost('big-tickets'));
  }, SLOW);

  test('on a small codebase are fine: no run is past the ceiling in the first days', () => {
    const early = new Run(RULES, 1);
    submit(early, layout('big-tickets').inputs);
    while (early.world.t < 10 * DAY) early.step();
    expect(early.world.log.events.some(e => e.kind === 'item' && e.data.op === 'started' && e.data.past === true)).toBe(false);
    expect(Number(line(run('big-tickets').lines, 'merged'))).toBeGreaterThan(0);
  }, SLOW);
});
