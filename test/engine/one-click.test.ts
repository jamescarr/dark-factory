import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Change } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { offerReadings, readings, waitingReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
/** Issues an act and steps until the hand has done with it. */
function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  send(run, act(name, args));
  do run.step();
  while (!idle(run));
}
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!.inputs;
const worker: Command = { type: 'place', kind: 'worker mid', x: 0, y: 0 };

describe('prompt with no ticket chosen', () => {
  test('writes its own ticket and starts the run, in one act that takes the time of both', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker);
    const minutes = (name: string, args: Record<string, number>) => RULES.acts.get(name)!.minutes(run.world, args);
    const written = minutes('write ticket', {});
    const chosen = minutes('prompt', { item: 1, part: 1 });
    expect(minutes('prompt', { part: 1 })).toBe(chosen + written);

    send(run, act('prompt', { part: 1 }));
    let spent = 0;
    while (!idle(run)) {
      run.step();
      spent += 1;
    }
    expect(spent).toBe(chosen + written);
    // One ticket, written by the act; it is in the worker's hands and on no desk.
    expect(events(run, 'ticket written')).toHaveLength(1);
    expect(run.world.hand.desk).toEqual([]);
    expect(run.world.stations.get(1)!.work).toHaveLength(1);
    expect(events(run, 'item', 'started').map(e => e.data.id)).toEqual([1]);
    expect(run.world.items.get(1)!.type).toBe('ticket');
    // The run it starts is a hand prompt's: full clarity.
    runTo(run, run.world.t + 200);
    expect(events(run, 'run').map(e => [e.data.id, e.data.clarity])).toEqual([[1, 1]]);
    expect(run.world.items.get(1)!.type).toBe('change');
  });

  test('queued behind a ticket being written, it waits for that ticket and spends the time of the run alone', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker);
    const minutes = (name: string, args: Record<string, number>) => RULES.acts.get(name)!.minutes(run.world, args);
    const written = minutes('write ticket', {});
    const chosen = minutes('prompt', { item: 1, part: 1 });
    // The prompt is issued while the desk is empty: it is a click on Prompt right after one on Write.
    send(run, act('write ticket'), act('prompt', { part: 1 }));
    let spent = 0;
    while (!idle(run)) {
      run.step();
      spent += 1;
    }
    expect(spent).toBe(written + chosen);
    expect(events(run, 'ticket written')).toHaveLength(1);
    expect(run.world.hand.desk).toEqual([]);
    expect(events(run, 'item', 'started').map(e => e.data.id)).toEqual([1]);
  });

  test('a prompt that names a need takes a ticket on the desk that answers it, and writes its own when none does', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker, { type: 'place', kind: 'worker mid', x: 0, y: 120 });
    doAct(run, 'write ticket', { need: 1 });
    // The ticket on the desk answers need 1: a prompt for need 2 leaves it where it is.
    send(run, act('prompt', { part: 1, need: 2 }));
    while (!idle(run)) run.step();
    expect(events(run, 'ticket written').map(e => e.data.need)).toEqual([1, 2]);
    expect(run.world.hand.desk).toEqual([1]);
    send(run, act('prompt', { part: 2, need: 1 }));
    while (!idle(run)) run.step();
    expect(events(run, 'ticket written')).toHaveLength(2);
    expect(run.world.hand.desk).toEqual([]);
  });

  test('is refused with no worker free, for a part that is no worker and for a need that does not exist', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker, { type: 'place', kind: 'deploy', x: 240, y: 0 });
    expect(run.submit(act('prompt'))).toBe(false);
    expect(run.submit(act('prompt', { part: 9 }))).toBe(false);
    expect(run.submit(act('prompt', { part: 2 }))).toBe(false);
    expect(run.submit(act('prompt', { part: 1, need: 99 }))).toBe(false);
    send(run, act('prompt', { part: 1, need: 3 }));
    expect(events(run, 'ticket written')).toHaveLength(0);
    while (!idle(run)) run.step();
    expect(events(run, 'ticket written').map(e => e.data.need)).toEqual([3]);
    // The worker has its one place taken: a second click has nowhere to go.
    expect(run.submit(act('prompt', { part: 1 }))).toBe(false);
  });

  test('a prompt that names a held ticket still runs that ticket and writes none', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker);
    doAct(run, 'write ticket');
    doAct(run, 'prompt', { item: 1, part: 1 });
    expect(events(run, 'ticket written')).toHaveLength(1);
    expect(run.world.hand.desk).toEqual([]);
    expect(run.world.stations.get(1)!.work.map(w => w.item)).toEqual([1]);
  });

  test('the offers list a held ticket before a new one, and a new one when none is held', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, worker);
    const offer = () => offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === 'prompt');
    expect(offer()!.args).toEqual({ part: 1 });
    doAct(run, 'write ticket');
    expect(offer()!.args).toEqual({ item: 1, part: 1 });
  });
});

describe('a part that deploys merges what reaches it', () => {
  test('one click on prompt and one on deploy ship a feature, with no other act', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, ...layout('prompt-deploy'));
    doAct(run, 'prompt', { part: 1 });
    runTo(run, run.world.t + DAY);
    expect(read(run)).toMatchObject({ merged: 1, deploys: 0, features: 0 });
    // The deploy part merged the change as it arrived; no merge part and no merge act did.
    expect(events(run, 'item', 'merged').map(e => [e.data.part, e.data.by])).toEqual([[2, undefined]]);
    doAct(run, 'deploy', { part: 2 });
    runTo(run, run.world.t + DAY);
    expect(read(run)).toMatchObject({ deploys: 1, features: 1, acts: 2, 'acts by name': 'deploy 1, prompt 1' });
  });

  test('a held change carried to a deploy by hand is merged there', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, { type: 'place', kind: 'fixture', x: 0, y: 0 }, { type: 'place', kind: 'deploy', x: 240, y: 0 }, { type: 'place', kind: 'production', x: 480, y: 0 });
    send(run, { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' });
    for (const [setting, value] of [['item', 1], ['every', 1], ['count', 1]] as const) send(run, { type: 'set', id: 1, setting, value });
    runTo(run, 5);
    const change = run.world.items.get(1) as Change;
    expect(change.merged).toBe(false);
    expect(run.submit(act('deploy', { part: 2 }))).toBe(false);
    doAct(run, 'move item', { item: 1, part: 2, port: 'in' });
    expect(change.merged).toBe(true);
    expect(events(run, 'item', 'merged').map(e => [e.data.id, e.data.part])).toEqual([[1, 2]]);
    doAct(run, 'deploy', { part: 2 });
    runTo(run, run.world.t + 100);
    expect(read(run)).toMatchObject({ deploys: 1, features: 1 });
  });

  test('only a part that deploys does it: a change that reaches anything else stays as it was', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, { type: 'place', kind: 'fixture', x: 0, y: 0 }, { type: 'place', kind: 'unit tests', x: 240, y: 0 });
    for (const [setting, value] of [['item', 1], ['every', 1], ['count', 3]] as const) send(run, { type: 'set', id: 1, setting, value });
    send(run, { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' });
    runTo(run, 60);
    expect(events(run, 'item', 'queued').length).toBeGreaterThan(0);
    expect(events(run, 'item', 'merged')).toEqual([]);
  });

  test('a merge part in front of the deploy still does the merging', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, ...layout('deploy-nightly'));
    runTo(run, 10 * DAY);
    const merged = events(run, 'item', 'merged');
    expect(merged.length).toBeGreaterThan(0);
    // The merge part is part 4; the deploy, part 5, merged none of them.
    expect(merged.every(e => e.data.part === 4)).toBe(true);
    expect(read(run).features).toBeGreaterThan(0);
  });
});

describe('the clicker bot on prompt-deploy', () => {
  const lines = (days: number) => {
    const out = play(RULES, { layout: LAYOUTS.find(l => l.name === 'prompt-deploy')!, bot: BOTS.find(b => b.name === 'clicker')!, days, seed: 1 });
    return { ...out, value: (key: string) => out.lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2) };
  };

  test('ships features with no act but prompt and deploy, and the acts add up', () => {
    const { value, replayMatches } = lines(10);
    expect(Number(value('features'))).toBeGreaterThan(0);
    const by = Object.fromEntries(value('acts by name').split(', ').map(pair => pair.split(' ')));
    expect(Object.keys(by).sort()).toEqual(['deploy', 'prompt']);
    expect(Number(value('acts'))).toBe(Number(by.prompt) + Number(by.deploy));
    expect(replayMatches).toBe(true);
  });

  test('an empty run reads no acts by name', () => {
    expect(read(openRun(new Run(RULES, 1)))['acts by name']).toBe('none');
  });
});
