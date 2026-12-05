import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { EVERY, FIRES } from '../../src/engine/deploy';
import { heldForPlayer } from '../../src/engine/factory';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, type PortRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const deployAct = (part: number): Command => ({ type: 'act', act: 'deploy', args: { part } });

interface Build {
  /** Whether the fixtures' changes count as merged. */
  merged?: boolean;
  /** Whether the deploy has a production wired to it. */
  production?: boolean;
  /** One fixture per entry, each making one change that answers the need. */
  needs?: number[];
}

/** A deploy (part 1) that fires as `fires` says, a production (part 2) and a fixture per need, each sending its change to the deploy. */
function build(fires: number, { merged = true, production = true, needs = [0, 1] }: Build = {}): Run {
  const run = new Run(RULES, 1);
  send(run, { type: 'place', kind: 'deploy', x: 240, y: 0 });
  if (fires !== 0) send(run, { type: 'set', id: 1, setting: 'fires', value: fires });
  if (production) send(run, { type: 'place', kind: 'production', x: 480, y: 0 }, { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' });
  for (const need of needs) {
    const id = run.world.nextPartId;
    const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
    send(run, { type: 'place', kind: 'fixture', x: 0, y: id * 160 }, set('item', 1), set('count', 1), set('every', 10), set('need', need));
    if (merged) send(run, set('merged', 1));
    send(run, { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' });
  }
  return run;
}

/** Items queued at deploy part `id`. */
const waiting = (run: Run, id = 1) => run.world.stations.get(id)!.queues.get('in')!.items.length;

describe('a deploy', () => {
  test('is the only way merged changes reach production, and subscribers follow what is deployed', () => {
    const run = build(0);
    runTo(run, 60 * DAY);
    expect(events(run, 'item', 'merged')).toHaveLength(2);
    expect(waiting(run)).toBe(2);
    expect(read(run)).toMatchObject({ deploys: 0, features: 0, subscribers: 0, revenue: 0 });

    send(run, deployAct(1));
    runTo(run, 61 * DAY);
    expect(read(run)).toMatchObject({ deploys: 1, 'changes deployed': 2, features: 2 });
    expect(waiting(run)).toBe(0);
    // The changes live inside the release, then inside production's product; none is an item of its own any more.
    expect([...run.world.items.values()].some(i => i.type === 'change')).toBe(false);
    runTo(run, 120 * DAY);
    expect(read(run).subscribers).toBeGreaterThan(0);
  });

  test('takes every merged change waiting as one release, however many arrive', () => {
    const run = build(1, { needs: [0, 1, 0, 1, 0] });
    runTo(run, DAY);
    const started = events(run, 'deploy', 'started');
    expect(started.map(e => [e.data.changes, e.data.by])).toEqual([[5, 'on merge']]);
    expect(read(run)).toMatchObject({ deploys: 1, 'changes deployed': 5, 'changes per deploy': 5, features: 5 });
  });

  test('on a schedule fires at its own minutes and ships what merged since the last one', () => {
    const run = build(2, { needs: [0, 1, 0] });
    send(run, { type: 'set', id: 1, setting: 'every', value: 120 });
    runTo(run, 119);
    expect(waiting(run)).toBe(3);
    expect(events(run, 'deploy')).toEqual([]);
    runTo(run, 125);
    expect(events(run, 'deploy', 'started').map(e => [e.t, e.data.changes, e.data.by])).toEqual([[120, 3, 'on a schedule']]);
    runTo(run, 2 * DAY);
    expect(read(run)).toMatchObject({ deploys: 1, 'changes deployed': 3 });
  });

  test('merges a change that reaches it unmerged, and ships it only on a deploy', () => {
    const run = build(0, { merged: false });
    runTo(run, DAY);
    expect(waiting(run)).toBe(2);
    expect(events(run, 'item', 'merged').map(e => e.data.part)).toEqual([1, 1]);
    expect(events(run, 'deploy')).toEqual([]);
    expect(read(run)).toMatchObject({ deploys: 0, features: 0, merged: 2 });
    send(run, deployAct(1));
    runTo(run, 2 * DAY);
    expect(read(run)).toMatchObject({ deploys: 1, 'changes deployed': 2, features: 2 });
  });

  test('is not live until it reaches production: a release nothing takes is held for the player', () => {
    const run = build(0, { production: false });
    runTo(run, DAY);
    send(run, deployAct(1));
    runTo(run, 2 * DAY);
    const held = run.world.stations.get(1)!.outlets.get('done')!.items;
    expect(held).toHaveLength(1);
    expect(heldForPlayer(run.world)).toBe(1);
    const release = run.world.items.get(held[0]!)!;
    expect(release.type === 'release' && release.changes.length).toBe(2);
    expect(read(run)).toMatchObject({ deploys: 0, features: 0, subscribers: 0 });
  });

  test('on a schedule, changes pile up between deploys and ship in batches', () => {
    const run = new Run(RULES, 1);
    send(run, ...LAYOUTS.find(l => l.name === 'deploy-nightly')!.inputs);
    runTo(run, 10 * DAY);
    const started = events(run, 'deploy', 'started');
    expect(started.length).toBeGreaterThan(1);
    expect(started.every(e => e.t % DAY === 0 && e.data.by === 'on a schedule')).toBe(true);
    expect(started.some(e => (e.data.changes as number) > 1)).toBe(true);
    // Every change that reached the deploy is in a release or still waits for the next one.
    const shipped = started.reduce((sum, e) => sum + (e.data.changes as number), 0);
    expect(shipped + waiting(run, 5)).toBe(events(run, 'item', 'queued').filter(e => e.data.part === 5).length);
    expect(read(run).features).toBe(events(run, 'deploy', 'live').reduce((sum, e) => sum + (e.data.changes as number), 0));
  });
});

describe('the deploy act', () => {
  test('takes the hand’s time, ships by hand whatever the part fires on, and is refused when it cannot', () => {
    const run = build(2);
    send(run, { type: 'set', id: 1, setting: 'every', value: 43200 });
    runTo(run, 2 * DAY);
    const at = run.world.t;
    expect(run.submit({ type: 'act', act: 'deploy', args: {} })).toBe(false);
    expect(run.submit({ type: 'act', act: 'deploy', args: { part: '1' } })).toBe(false);
    expect(run.submit(deployAct(2))).toBe(false);
    expect(run.submit(deployAct(99))).toBe(false);
    send(run, deployAct(1));
    runTo(run, at + 13);
    expect(events(run, 'deploy', 'started')).toEqual([]);
    runTo(run, at + 20);
    expect(events(run, 'act started').map(e => e.data.minutes)).toEqual([15]);
    const started = events(run, 'deploy', 'started');
    expect(started.map(e => [e.data.changes, e.data.by])).toEqual([[2, 'hand']]);
    expect(started[0]!.t).toBeGreaterThanOrEqual(at + 14);
    // With nothing left to ship the act is refused again.
    expect(run.submit(deployAct(1))).toBe(false);
  });

  test('a run with deploys by hand replays from its saved text to the same digest', () => {
    const run = build(0);
    runTo(run, DAY);
    send(run, deployAct(1));
    runTo(run, 5 * DAY);
    expect(read(run).deploys).toBe(1);
    const again = restore(RULES, parseSave(JSON.stringify(run.save()))!)!;
    expect(again.digest).toBe(run.digest);
    expect(read(again).features).toBe(2);
  });
});

describe('the rows', () => {
  const inn = (carries: 'change' | 'release'): PortRow => ({ name: 'in', dir: 'in', carries, queue: 1 });
  const done = (carries: 'change' | 'release'): PortRow => ({ name: 'done', dir: 'out', carries });
  const base = { kind: 'x', role: 'controller' as const };
  const deploying = { ...base, deploys: true, ports: [inn('change'), done('release')], capacity: 1, settings: [FIRES, EVERY] };
  const bad = (spec: Parameters<typeof partRow>[0]) => () => checkRow(partRow(spec));

  test('the catalog has a deploy and a production, and both can be played', () => {
    expect(RULES.parts.get('deploy')).toMatchObject({ deploys: true, serves: false });
    expect(RULES.parts.get('production')).toMatchObject({ deploys: false, serves: true });
    expect(RULES.acts.has('deploy')).toBe(true);
  });

  test('a row that deploys takes changes, sends releases and has both settings', () => {
    expect(bad(deploying)).not.toThrow();
    expect(bad({ ...deploying, ports: [inn('release'), done('release')] })).toThrow('part x: a part that deploys takes changes');
    expect(bad({ ...deploying, ports: [inn('change'), done('change')] })).toThrow('sends releases out of done');
    expect(bad({ ...deploying, capacity: 0 })).toThrow('at least one release at a time');
    expect(bad({ ...deploying, settings: [EVERY] })).toThrow('has a fires setting');
    expect(bad({ ...deploying, settings: [FIRES, { ...EVERY, step: 1 }] })).toThrow('has a every setting');
  });

  test('a row that serves takes releases and needs no done port', () => {
    expect(bad({ ...base, serves: true, ports: [inn('release')] })).not.toThrow();
    expect(bad({ ...base, serves: true, ports: [inn('change'), done('change')] })).toThrow('a part that serves takes releases');
    expect(bad({ ...deploying, serves: true })).toThrow('does not also deploy');
    expect(bad({ ...base, ports: [inn('release')] })).toThrow('has a done port');
  });
});

describe('play', () => {
  test('deploy-nightly deploys, in batches, and replays', () => {
    const result = play(RULES, { layout: LAYOUTS.find(l => l.name === 'deploy-nightly')!, bot: BOTS.find(b => b.name === 'idle')!, days: 10, seed: 1 });
    const value = (key: string) => Number(result.lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
    expect(value('deploys')).toBeGreaterThan(0);
    expect(value('changes per deploy')).toBeGreaterThan(1);
    expect(result.replayMatches).toBe(true);
  });
});
