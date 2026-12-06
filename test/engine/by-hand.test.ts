import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { lineOf } from '../../src/engine/held';
import type { Command } from '../../src/engine/input';
import { QUALITY, type Change } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const HAND_ACTS = ['merge', 'move item', 'prompt', 're-prompt', 'read result', 'write ticket'];

const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const submit = (run: Run, command: Command) => expect(run.submit(command)).toBe(true);
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const itemEvents = (run: Run, op: string, id?: number) =>
  events(run, 'item').filter(e => e.data.op === op && (id === undefined || e.data.id === id));
const stepTo = (run: Run, t: number) => {
  while (run.world.t < t) run.step();
};
const handIdle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
const station = (run: Run, id: number) => run.world.stations.get(id)!;
const change = (run: Run, id: number) => run.world.items.get(id) as Change;

/** Issue an act and step until the hand has done with it. */
function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  submit(run, act(name, args));
  do run.step();
  while (!handIdle(run));
}

/** Steps until the part has nothing in work. */
function untilFree(run: Run, part: number): void {
  while (station(run, part).work.length > 0) run.step();
}

const worker: Command = { type: 'place', kind: 'worker mid', x: 0, y: 0 };

/** A fixture, unwired, that makes `count` changes one minute apart, each with every quality field at `quality`. Part id 1. */
function feed(run: Run, count: number, quality: number): void {
  const commands: Command[] = [
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'every', value: 1 },
    { type: 'set', id: 1, setting: 'count', value: count },
    ...QUALITY.map((setting): Command => ({ type: 'set', id: 1, setting, value: quality })),
  ];
  // A setting already at the value asked for is refused, and that is fine.
  for (const c of commands) run.submit(c);
  expect(run.world.stations.get(1)?.row.kind).toBe('fixture');
  stepTo(run, count + 2);
}

describe('the acts that move work', () => {
  test('from an empty board one change ships with acts alone, and every run took a full prompt', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, worker);
    doAct(run, 'write ticket');
    expect(run.world.hand.desk).toEqual([1]);
    expect(read(run)['held for player']).toBe('1 of 1');

    doAct(run, 'prompt', { item: 1, part: 1 });
    expect(run.world.hand.desk).toEqual([]);
    for (let attempt = 1; ; attempt++) {
      expect(attempt).toBeLessThan(20);
      untilFree(run, 1);
      expect(change(run, 1).type).toBe('change');
      doAct(run, 'read result', { item: 1 });
      if (change(run, 1).report?.attempt !== change(run, 1).attempt) break;
      doAct(run, 're-prompt', { item: 1, part: 1 });
    }
    expect(change(run, 1).merged).toBe(false);
    doAct(run, 'merge', { item: 1 });

    expect(change(run, 1).merged).toBe(true);
    expect(read(run).merged).toBe(1);
    expect(itemEvents(run, 'merged').map(e => e.data.by)).toEqual(['hand']);
    const runs = events(run, 'run');
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every(e => e.data.clarity === 1)).toBe(true);
    expect(run.world.hand.done).toBe(run.world.hand.issued);
  });

  test('a prompt takes a held ticket to a worker with a free place, and nothing else', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, worker);
    submit(run, { type: 'place', kind: 'unit tests', x: 0, y: 100 });
    doAct(run, 'write ticket');
    doAct(run, 'write ticket');
    expect(run.submit(act('prompt', { item: 1, part: 2 }))).toBe(false);
    expect(run.submit(act('prompt', { item: 1, part: 9 }))).toBe(false);
    expect(run.submit(act('prompt', { item: 9, part: 1 }))).toBe(false);
    expect(run.submit(act('prompt', { item: 1 }))).toBe(false);
    submit(run, act('prompt', { item: 1, part: 1 }));
    run.step();
    // One place in work: while the first run is in the hand the second prompt waits behind it, and the worker is busy when it lands.
    submit(run, act('prompt', { item: 2, part: 1 }));
    while (!handIdle(run)) run.step();
    expect(station(run, 1).work.map(w => w.item)).toEqual([1]);
    expect(run.world.hand.desk).toEqual([2]);
    expect(events(run, 'act dropped').length).toBe(1);
    expect(run.submit(act('prompt', { item: 2, part: 1 }))).toBe(false);
  });

  test('a prompt and a re-prompt refuse items of the wrong kind, and a change is read once', () => {
    const run = openRun(new Run(RULES, 1));
    feed(run, 1, 1);
    submit(run, worker);
    // The fixture is part 1 and the worker is part 2.
    expect(lineOf(run.world, 1)).not.toBeNull();
    expect(run.submit(act('prompt', { item: 1, part: 2 }))).toBe(false);
    doAct(run, 'read result', { item: 1 });
    expect(change(run, 1).report).toBeNull();
    expect(run.submit(act('read result', { item: 1 }))).toBe(false);
    expect(run.submit(act('re-prompt', { item: 1, part: 2 }))).toBe(false);
    doAct(run, 'merge', { item: 1 });
    expect(run.submit(act('merge', { item: 1 }))).toBe(false);
    expect(run.submit(act('read result', { item: 1 }))).toBe(false);
    doAct(run, 'write ticket');
    const ticket = run.world.hand.desk[0]!;
    expect(run.submit(act('read result', { item: ticket }))).toBe(false);
    expect(run.submit(act('merge', { item: ticket }))).toBe(false);
    expect(run.submit(act('re-prompt', { item: ticket, part: 2 }))).toBe(false);
  });

  test('a failure re-prompts to a new attempt at full clarity, which has to be read again', () => {
    const run = openRun(new Run(RULES, 1));
    feed(run, 1, 0.2);
    submit(run, { type: 'place', kind: 'worker mid', x: 0, y: 0 });
    doAct(run, 'read result', { item: 1 });
    const report = change(run, 1).report;
    expect(report?.attempt).toBe(1);
    expect(report?.precision).toBe(1);
    // The player's own read failed it: no gate looked at it.
    expect(report?.gates).toBeUndefined();
    expect(report!.fields.length).toBeGreaterThan(0);
    for (const field of report!.fields) expect(change(run, 1).quality[field]).toBeLessThan(0.5);
    expect(run.submit(act('read result', { item: 1 }))).toBe(false);

    doAct(run, 're-prompt', { item: 1, part: 2 });
    untilFree(run, 2);
    expect(change(run, 1).attempt).toBe(2);
    expect(change(run, 1).report).toBeNull();
    expect(events(run, 'run').map(e => [e.data.attempt, e.data.clarity])).toEqual([[2, 1]]);
    submit(run, act('read result', { item: 1 }));
  });

  test('the player reads sharper and slower than any check in the catalog', () => {
    const own = RULES.acts.get('read result')!;
    const rates = own.tuning!;
    const minutes = own.minutes(new Run(RULES, 1).world, {});
    for (const row of RULES.parts.values()) {
      if (row.lens === null) continue;
      for (const field of QUALITY) expect(rates[field]).toBeGreaterThan(row.catchRates[field]);
      expect(minutes).toBeGreaterThan(row.time);
    }
  });

  test('reading a change full of faults catches most of them', () => {
    const run = openRun(new Run(RULES, 1));
    feed(run, 60, 0.2);
    const caught = Object.fromEntries(QUALITY.map(f => [f, 0]));
    for (let id = 1; id <= 60; id++) {
      doAct(run, 'read result', { item: id });
      for (const field of change(run, id).report?.fields ?? []) caught[field]! += 1;
    }
    for (const field of QUALITY) expect(caught[field]).toBeGreaterThan(30);
  });

  test('move item hands a held item to a part, as a wire would, and a full queue refuses it', () => {
    const run = openRun(new Run(RULES, 1));
    feed(run, 4, 1);
    submit(run, worker);
    submit(run, { type: 'place', kind: 'unit tests', x: 0, y: 100 });
    // The fixture is part 1, the worker 2 and the gate 3.
    expect(run.submit(act('move item', { item: 1, part: 3, port: 'nope' }))).toBe(false);
    expect(run.submit(act('move item', { item: 1, part: 9, port: 'in' }))).toBe(false);
    expect(run.submit(act('move item', { item: 1, part: 3, port: 'done' }))).toBe(false);
    doAct(run, 'move item', { item: 1, part: 3, port: 'in' });
    expect(lineOf(run.world, 1)).toBeNull();
    expect(itemEvents(run, 'moved', 1).map(e => e.data.by)).toEqual(['hand']);
    expect(station(run, 3).received).toBe(1);
    stepTo(run, run.world.t + 10);
    expect(itemEvents(run, 'out', 1).map(e => e.data.part)).toEqual([3]);

    // A ticket does not fit a port that takes changes.
    doAct(run, 'write ticket');
    expect(run.submit(act('move item', { item: run.world.hand.desk[0]!, part: 3, port: 'in' }))).toBe(false);

    // The worker's rework queue holds two; with the worker busy a third is refused.
    doAct(run, 'prompt', { item: run.world.hand.desk[0]!, part: 2 });
    doAct(run, 'move item', { item: 2, part: 2, port: 'rework' });
    doAct(run, 'move item', { item: 3, part: 2, port: 'rework' });
    expect(station(run, 2).queues.get('rework')!.items).toEqual([2, 3]);
    expect(run.submit(act('move item', { item: 4, part: 2, port: 'rework' }))).toBe(false);
  });
});

describe('lead time', () => {
  /** What the log says about one item that was written by hand and merged: minutes in all, and minutes in work. */
  function lifeOf(run: Run, id: number) {
    const written = events(run, 'ticket written').find(e => e.data.id === id)!.t;
    const merged = itemEvents(run, 'merged', id)[0]!.t;
    let work = 0;
    for (const start of itemEvents(run, 'started', id)) {
      work += itemEvents(run, 'out', id).find(e => e.t > start.t)!.t - start.t;
    }
    return { written, merged, work, total: merged - written };
  }

  test('a change shipped by hand splits into time in work and time waiting for the player', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, worker);
    doAct(run, 'write ticket');
    doAct(run, 'prompt', { item: 1, part: 1 });
    for (;;) {
      untilFree(run, 1);
      doAct(run, 'read result', { item: 1 });
      if (change(run, 1).report?.attempt !== change(run, 1).attempt) break;
      doAct(run, 're-prompt', { item: 1, part: 1 });
    }
    doAct(run, 'merge', { item: 1 });
    const { work, total } = lifeOf(run, 1);
    expect(work).toBeGreaterThan(0);
    const got = read(run);
    expect(got['lead time']).toBe(total);
    expect(got['lead time in work']).toBe(`${Math.round((100 * work) / total)}%`);
    // Nothing else holds a hand-built change: not in work means waiting for the player.
    expect(got['lead time waiting for player']).toBe(`${Math.round((100 * (total - work)) / total)}%`);
  });

  test('time in a queue or on a wire is neither; wiring a held output stops the wait at that minute', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, worker);
    doAct(run, 'write ticket');
    doAct(run, 'prompt', { item: 1, part: 1 });
    untilFree(run, 1);
    stepTo(run, run.world.t + 50);
    submit(run, { type: 'place', kind: 'merge', x: 0, y: 100 });
    submit(run, { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' });
    stepTo(run, run.world.t + 10);
    expect(change(run, 1).merged).toBe(true);
    const written = events(run, 'ticket written')[0]!.t;
    const started = itemEvents(run, 'started', 1)[0]!.t;
    const out = itemEvents(run, 'out', 1).find(e => e.data.part === 1)!.t;
    const queued = itemEvents(run, 'queued', 1)[0]!.t;
    const merged = itemEvents(run, 'merged', 1)[0]!.t;
    const waiting = started - written + (queued - out);
    expect(queued - out).toBeGreaterThanOrEqual(50);
    expect(merged).toBeGreaterThan(queued);
    expect(read(run)['lead time waiting for player']).toBe(`${Math.round((100 * waiting) / (merged - written))}%`);
  });

  test('a factory wired end to end never waits for the player', () => {
    const run = openRun(new Run(RULES, 1));
    const commands: Command[] = [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'every', value: 50 },
      { type: 'set', id: 1, setting: 'count', value: 5 },
      { type: 'place', kind: 'worker mid', x: 100, y: 0 },
      { type: 'place', kind: 'merge', x: 200, y: 0 },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
      { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    ];
    for (const c of commands) submit(run, c);
    stepTo(run, DAY);
    const got = read(run);
    expect(got.merged).toBeGreaterThan(0);
    expect(got['lead time waiting for player']).toBe('0%');
    expect(parseInt(got['lead time in work'] as string)).toBeGreaterThan(0);
  });

  test('an empty board and a board nothing has merged on show no lead time', () => {
    const run = openRun(new Run(RULES, 1));
    stepTo(run, 10);
    expect(Object.keys(read(run)).some(k => k.startsWith('lead time'))).toBe(false);
  });
});

describe('the hand bot on one worker', () => {
  const layout = LAYOUTS.find(l => l.name === 'one-worker')!;
  const bot = BOTS.find(b => b.name === 'hand')!;

  for (const seed of [1, 2, 3]) {
    test(`seed ${seed}: ships changes, spends every hour, waits mostly on itself, and replays`, () => {
      const run = openRun(new Run(RULES, seed));
      for (const c of layout.inputs) submit(run, c);
      const policy = bot.start();
      for (let day = 0; day < 10; day++) {
        while (run.world.t < (day + 1) * DAY) {
          for (const command of policy(run.world)) run.submit(command);
          run.step();
        }
        // Day `day` is over and the clock has not yet run the first minute of the next: all eight hours were spent.
        expect(run.world.hand.spent).toBe(480);
      }
      const got = read(run);
      expect(got.merged).toBeGreaterThan(0);
      expect(parseInt(got['lead time waiting for player'] as string)).toBeGreaterThan(50);
      expect(got['dark days in a row']).toBe(0);
      const used = new Set(events(run, 'act').map(e => e.data.act));
      expect([...used].every(name => HAND_ACTS.includes(name as string))).toBe(true);
      expect(used.has('prompt') && used.has('read result') && used.has('merge')).toBe(true);

      const again = restore(RULES, parseSave(JSON.stringify(run.save()))!);
      expect(again?.digest).toBe(run.digest);
    });
  }

  test('play prints the proof lines', () => {
    const { lines, replayMatches } = play(RULES, { layout, bot, days: 10, seed: 1 });
    const value = (key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
    expect(Number(value('merged'))).toBeGreaterThan(0);
    expect(parseInt(value('lead time waiting for player'))).toBeGreaterThan(50);
    expect(replayMatches).toBe(true);
    expect(lines).toContain('replay: match');
  });

  test('another seed plays another run', () => {
    const digest = (seed: number) => play(RULES, { layout, bot, days: 4, seed }).lines.find(l => l.startsWith('digest:'));
    expect(digest(1)).not.toBe(digest(2));
  });
});
