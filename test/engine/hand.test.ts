import { describe, expect, test } from 'bun:test';
import type { Act } from '../../src/engine/act';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { emit } from '../../src/engine/world';
import { shipper } from './fixture';

const DAY = CLOCK.minutesPerDay;
const write: Command = { type: 'act', act: 'write ticket', args: {} };

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t) run.step();
};
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);

/** Acts that take as many minutes as their `minutes` argument. `gated` is refused while `open` is false. */
let open = true;
const chore: Act = {
  name: 'chore',
  refuses: () => null,
  minutes: (_world, args) => args.minutes as number,
  apply: world => emit(world, 'chore done', {}),
};
const gated: Act = { ...chore, name: 'gated', refuses: () => (open ? null : REASONS.notGivenWhatItNeeds) };
const rules = makeRules({ parts: [], systems: [], acts: [chore, gated] });
const shipping = () => makeRules({ parts: [], systems: [shipper()], acts: [chore, gated] });
const doing = (act: string, ...minutes: number[]): Command[] => minutes.map(m => ({ type: 'act', act, args: { minutes: m } }));
const chores = (...minutes: number[]) => doing('chore', ...minutes);

describe('the hand', () => {
  test('more acts than a day holds finish across several days', () => {
    const run = new Run(RULES, 1);
    for (let i = 0; i < 40; i++) expect(run.submit(write)).toBe(true);
    runTo(run, 3 * DAY);
    const perDay = [0, 0, 0];
    for (const e of events(run, 'act done')) perDay[Math.floor(e.t / DAY)]! += 1;
    expect(perDay).toEqual([16, 16, 8]);
    expect(read(run)).toMatchObject({ acts: 40, 'acts done': 40, 'acts waiting': 0 });
    expect(events(run, 'ticket written').length).toBe(40);
  });

  test('acts run one at a time, in the order they were issued, each for its minutes', () => {
    open = true;
    const run = new Run(rules, 1);
    for (const c of chores(10, 20, 5)) run.submit(c);
    runTo(run, 60);
    expect(events(run, 'act started').map(e => [e.data.id, e.t])).toEqual([[1, 0], [2, 10], [3, 30]]);
    expect(events(run, 'act done').map(e => [e.data.id, e.t])).toEqual([[1, 9], [2, 29], [3, 34]]);
  });

  test('an act the day cannot hold carries over and finishes the next day', () => {
    open = true;
    const run = new Run(rules, 1);
    run.submit(chores(700)[0]!);
    runTo(run, DAY);
    expect(events(run, 'act done').length).toBe(0);
    expect(read(run)).toMatchObject({ 'acts waiting': 1, 'hours left': 8 });
    runTo(run, 2 * DAY);
    expect(events(run, 'act done').map(e => e.t)).toEqual([DAY + 219]);
  });

  test('hours left fall only while the hand works, and refill at midnight', () => {
    open = true;
    const run = new Run(rules, 1);
    expect(read(run)['hours left']).toBe(8);
    run.submit(chores(600)[0]!);
    runTo(run, 90);
    expect(read(run)['hours left']).toBe(6.5);
    runTo(run, 480);
    expect(read(run)['hours left']).toBe(0);
    runTo(run, DAY - 1);
    expect(read(run)['hours left']).toBe(0);
    runTo(run, DAY);
    expect(read(run)['hours left']).toBe(8);

    const quiet = new Run(rules, 1);
    runTo(quiet, 700);
    expect(read(quiet)['hours left']).toBe(8);
  });

  test('a day with a release and no act is dark, and an act ends the run', () => {
    open = true;
    const run = new Run(shipping(), 1);
    runTo(run, 3 * DAY);
    expect(read(run)['dark days in a row']).toBe(3);
    run.submit(chores(10)[0]!);
    expect(read(run)['dark days in a row']).toBe(0);
    runTo(run, 6 * DAY);
    expect(read(run)['dark days in a row']).toBe(2);
  });

  test('a day with no release is not dark, act or no act', () => {
    open = true;
    const run = new Run(rules, 1);
    runTo(run, 5 * DAY);
    expect(read(run)['dark days in a row']).toBe(0);
  });

  test('a day with neither a release nor an act leaves the run as it was', () => {
    open = true;
    const run = new Run(makeRules({ parts: [], systems: [shipper(new Set([0, 3]))], acts: [chore] }), 1);
    runTo(run, 2 * DAY);
    expect(read(run)['dark days in a row']).toBe(1);
    runTo(run, 4 * DAY + 1);
    expect(read(run)['dark days in a row']).toBe(2);
    runTo(run, 9 * DAY);
    expect(read(run)['dark days in a row']).toBe(2);
  });

  test('a day with an act and a release is lit, whichever came first', () => {
    open = true;
    const run = new Run(makeRules({ parts: [], systems: [shipper(new Set([0, 1, 2]))], acts: [chore] }), 1);
    runTo(run, 500);
    run.submit(chores(10)[0]!);
    runTo(run, DAY + 700);
    run.submit(chores(10)[0]!);
    runTo(run, DAY + 800);
    expect(read(run)['dark days in a row']).toBe(0);
    runTo(run, 3 * DAY);
    expect(read(run)['dark days in a row']).toBe(1);
  });

  test('work carried into a day keeps that day lit', () => {
    open = true;
    const run = new Run(shipping(), 1);
    run.submit(chores(700)[0]!);
    runTo(run, 3 * DAY);
    expect(read(run)['dark days in a row']).toBe(1);
  });

  test('an act refused when the hand picks it up is dropped and costs no time', () => {
    open = true;
    const run = new Run(rules, 1);
    for (const c of [...chores(10), ...doing('gated', 5), ...chores(10)]) run.submit(c);
    runTo(run, 5);
    open = false;
    runTo(run, 30);
    open = true;
    expect(events(run, 'act dropped').map(e => [e.data.id, e.t])).toEqual([[2, 10]]);
    expect(events(run, 'act started').map(e => [e.data.id, e.t])).toEqual([[1, 0], [3, 10]]);
    expect(events(run, 'act done').map(e => [e.data.id, e.t])).toEqual([[1, 9], [3, 19]]);
  });

  test('an act refused when its time is spent is dropped, and the time stays spent', () => {
    open = true;
    const run = new Run(rules, 1);
    run.submit(doing('gated', 5)[0]!);
    runTo(run, 2);
    open = false;
    runTo(run, 10);
    open = true;
    expect(events(run, 'act started').length).toBe(1);
    expect(events(run, 'act dropped').length).toBe(1);
    expect(events(run, 'chore done').length).toBe(0);
    expect(read(run)).toMatchObject({ 'acts done': 0, 'acts waiting': 0, 'hours left': (480 - 5) / 60 });
  });

  test('an act must take a whole number of minutes', () => {
    open = true;
    for (const bad of [0, 0.5, -3, Number.NaN]) {
      const run = new Run(rules, 1);
      run.submit(chores(bad)[0]!);
      expect(() => run.step()).toThrow(RangeError);
    }
  });

  test('a save made in the middle of an act replays to the same hand', () => {
    const run = new Run(RULES, 3);
    for (let i = 0; i < 20; i++) run.submit(write);
    runTo(run, DAY + 100);
    const saved = parseSave(JSON.stringify(run.save()))!;
    const again = restore(RULES, saved)!;
    expect(again.digest).toBe(run.digest);
    expect(again.world.hand).toEqual(run.world.hand);
    expect(again.world.hand.current).not.toBeNull();
    runTo(run, 3 * DAY);
    runTo(again, 3 * DAY);
    expect(again.digest).toBe(run.digest);
  });

  test('one more act changes the run', () => {
    const digest = (n: number) => {
      const run = new Run(RULES, 1);
      for (let i = 0; i < n; i++) run.submit(write);
      runTo(run, DAY);
      return run.digest;
    };
    expect(digest(3)).not.toBe(digest(4));
  });
});

describe('play: dark days', () => {
  const layout = LAYOUTS.find(l => l.name === 'empty')!;
  const lines = (bot: string, days: number, from = layout) => play(RULES, { layout: from, bot: BOTS.find(b => b.name === bot)!, days, seed: 1 });

  test('an idle run on an empty board has no dark day: nothing shipped', () => {
    const { lines: out, replayMatches } = lines('idle', 5);
    expect(out).toContain('dark days in a row: 0');
    expect(out).toContain('acts: 0');
    expect(replayMatches).toBe(true);
  });

  test('a factory that ships every night with no acts counts those days dark', () => {
    const { lines: out, replayMatches } = lines('idle', 10, LAYOUTS.find(l => l.name === 'deploy-nightly')!);
    const days = Number(out.find(line => line.startsWith('dark days in a row: '))!.slice('dark days in a row: '.length));
    const releases = Number(out.find(line => line.startsWith('deploys: '))!.slice('deploys: '.length));
    expect(out).toContain('acts: 0');
    expect(releases).toBeGreaterThan(0);
    expect(days).toBeGreaterThan(0);
    expect(days).toBeLessThanOrEqual(releases);
    expect(replayMatches).toBe(true);
  });

  test('the scribe writes tickets all day and no day is dark', () => {
    const { lines: out, replayMatches } = lines('scribe', 5);
    expect(out).toContain('dark days in a row: 0');
    expect(out).toContain('acts done: 80');
    expect(out).toContain('hours left: 8');
    expect(replayMatches).toBe(true);
  });
});
