import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { INCIDENT, fireChance } from '../../src/engine/incident';
import { parseCommand, type Command } from '../../src/engine/input';
import type { QualityField } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
// Enough users that a latent defect fires on the first day it is dealt.
const CROWD = 1e9;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

interface Spec {
  /** Quality fields to set, in [0, 1]; a field not named is 1, which is no defect. */
  quality?: Partial<Record<QualityField, number>>;
}

interface Build {
  users?: number;
  /** Kinds of part to place beside the factory, in order. */
  parts?: string[];
}

/**
 * A deploy (part 1) that fires on merge, a production (part 2) and one fixture per spec, each making one merged change for the deploy.
 * The deck is off: these tests are about the incidents that escaped defects open, not the outside's.
 */
function build(specs: Spec[], { users, parts = [] }: Build = {}): Run {
  const run = openRun(new Run(RULES, 1));
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 1, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
  );
  if (users !== undefined) send(run, { type: 'traffic', users });
  for (const { quality = {} } of specs) {
    const id = run.world.nextPartId;
    const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
    send(
      run,
      { type: 'place', kind: 'fixture', x: 0, y: id * 160 },
      set('item', 1),
      set('count', 1),
      set('every', 10),
      set('merged', 1),
      ...Object.entries(quality).map(([field, value]) => set(field, value)),
      { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' },
    );
  }
  for (const kind of parts) send(run, { type: 'place', kind, x: 0, y: 900 });
  return run;
}

const faulty: Spec = { quality: { correctness: 0 } };
const clean: Spec = {};

/** The working minutes of each `respond` the hand took up, in order. */
const respondMinutes = (run: Run) =>
  events(run, 'act started')
    .filter(e => e.data.act === 'respond')
    .map(e => e.data.minutes as number);

/** Builds `specs` with a crowd, lets the one incident open and be detected, then has the hand respond four times and close it. */
function closed(specs: Spec[], parts: string[] = []): Run {
  const run = build(specs, { users: CROWD, parts });
  runTo(run, 5 * DAY);
  expect(run.world.production.incidents.size).toBe(1);
  const incident = [...run.world.production.incidents.keys()][0]!;
  for (let i = 0; i < 4; i++) send(run, { type: 'act', act: 'respond', args: { incident } });
  runTo(run, 10 * DAY);
  expect(read(run)).toMatchObject({ 'incidents open': 0, 'incidents closed': 1 });
  return run;
}

describe('latent defects', () => {
  test('a defect sits latent only once its change is live, one for each defective field, and a clean change has none', () => {
    const run = build([{ quality: { correctness: 0, operability: 0.2, fit: 0.5 } }, clean], { users: 0 });
    runTo(run, 5);
    expect(read(run)).toMatchObject({ 'latent defects': 0, features: 0 });
    runTo(run, DAY);
    expect(read(run)).toMatchObject({ 'latent defects': 2, features: 2 });
  });

  test('with no users nothing fires, however long it runs', () => {
    const run = build([faulty, faulty], { users: 0 });
    runTo(run, 60 * DAY);
    expect(read(run)).toMatchObject({ 'latent defects': 2, incidents: 0 });
  });

  test('a defect that went live today is first dealt tomorrow, and each fires once', () => {
    const run = build([faulty, { quality: { operability: 0 } }], { users: CROWD });
    runTo(run, DAY);
    expect(read(run)).toMatchObject({ 'latent defects': 2, incidents: 0 });
    runTo(run, 2 * DAY);
    expect(read(run)).toMatchObject({ 'latent defects': 0, incidents: 2, 'incidents open': 2 });
    runTo(run, 30 * DAY);
    expect(read(run).incidents).toBe(2);
  });

  test('traffic follows the subscribers until it is pinned', () => {
    const run = build([{ quality: {} }]);
    runTo(run, DAY);
    expect(read(run).users).toBe(read(run).subscribers);
    send(run, { type: 'traffic', users: 7 });
    expect(read(run).users).toBe(7);
  });
});

describe('the chance a defect fires', () => {
  const base = { field: 'correctness', size: 1 } as const;

  test('rises with the users, with the features and with the size of the release', () => {
    expect(fireChance(0, 10, base)).toBe(0);
    expect(fireChance(1000, 1, base)).toBeGreaterThan(0);
    expect(fireChance(10000, 1, base)).toBeGreaterThan(fireChance(1000, 1, base));
    expect(fireChance(1000, 50, base)).toBeGreaterThan(fireChance(1000, 5, base));
    expect(fireChance(1000, 5, { ...base, size: 8 })).toBeGreaterThan(fireChance(1000, 5, base));
    expect(fireChance(1000, 5, { ...base, field: 'fit' })).toBeLessThan(fireChance(1000, 5, base));
    expect(fireChance(1e12, 100, { ...base, size: 100 })).toBeLessThanOrEqual(1);
  });

  test('ten times the users opens more incidents, and every incident of the smaller run is in the larger', () => {
    const at = (users: number) => {
      const run = openRun(new Run(RULES, 1));
      send(run, ...LAYOUTS.find(l => l.name === 'live')!.inputs, { type: 'deck', dealt: false }, { type: 'traffic', users });
      runTo(run, 60 * DAY);
      return events(run, 'incident', 'opened').map(e => `${e.data.change} ${e.data.field}`);
    };
    const few = at(1000);
    const many = at(10000);
    expect(few.length).toBeGreaterThan(0);
    expect(many.length).toBeGreaterThan(few.length);
    for (const key of few) expect(many).toContain(key);
  });
});

describe('an incident', () => {
  test('nobody responds to is found through churn after the full stage, and then stays open', () => {
    const run = build([faulty], { users: CROWD });
    runTo(run, 60 * DAY);
    const stages = events(run, 'incident', 'stage');
    expect(stages.map(e => [e.data.stage, e.data.by, e.data.minutes])).toEqual([['detect', 'churn', INCIDENT.detect]]);
    expect(read(run)).toMatchObject({ incidents: 1, 'incidents open': 1, 'incidents closed': 0 });
    expect(events(run, 'incident', 'closed')).toHaveLength(0);
    expect(run.world.production.incidents.get(1)!.stage).toBe(1);
  });

  test('cannot be responded to before it is detected, and four responds close it, one stage each', () => {
    const run = build([faulty], { users: CROWD });
    runTo(run, 2 * DAY);
    expect(run.world.production.incidents.size).toBe(1);
    expect(run.submit({ type: 'act', act: 'respond', args: { incident: 1 } })).toBe(false);
    expect(run.submit({ type: 'act', act: 'respond', args: { incident: 99 } })).toBe(false);
    const done = closed([faulty]);
    expect(events(done, 'incident', 'stage').map(e => [e.data.stage, e.data.by])).toEqual([
      ['detect', 'churn'],
      ['diagnose', 'hand'],
      ['mitigate', 'hand'],
      ['fix', 'hand'],
      ['learn', 'hand'],
    ]);
    expect(events(done, 'incident', 'closed')).toHaveLength(1);
    expect(respondMinutes(done)).toEqual([INCIDENT.diagnose, INCIDENT.mitigate, INCIDENT.fix, INCIDENT.learn]);
    // Closed means gone: another respond is refused.
    expect(done.submit({ type: 'act', act: 'respond', args: { incident: 1 } })).toBe(false);
  });

  test('is found sooner by a monitoring part, and a second one cuts no more', () => {
    const detected = (parts: string[]) => {
      const run = build([faulty], { users: CROWD, parts });
      runTo(run, 5 * DAY);
      return events(run, 'incident', 'stage').map(e => [e.data.by, e.data.minutes]);
    };
    expect(detected([])).toEqual([['churn', INCIDENT.detect]]);
    const one = detected(['monitoring']);
    expect(one).toEqual([['monitoring', Math.round(INCIDENT.detect * 0.02)]]);
    expect(detected(['monitoring', 'monitoring'])).toEqual(one);
  });

  test('takes less time to mitigate with a rollback or feature flags, and less again with both', () => {
    const mitigate = (parts: string[]) => respondMinutes(closed([faulty], parts))[1]!;
    const none = mitigate([]);
    const rollback = mitigate(['rollback']);
    const flags = mitigate(['feature flags']);
    const both = mitigate(['rollback', 'feature flags']);
    expect(none).toBe(INCIDENT.mitigate);
    expect(rollback).toBeLessThan(none);
    expect(flags).toBeLessThan(none);
    expect(both).toBeLessThan(Math.min(rollback, flags));
  });

  test('takes longer to diagnose when its release is bigger, and the other stages take as long as before', () => {
    const small = respondMinutes(closed([faulty]));
    const big = respondMinutes(closed([faulty, clean, clean, clean, clean]));
    expect(big[0]!).toBeGreaterThan(small[0]!);
    expect(big.slice(1)).toEqual(small.slice(1));
  });

  test('a run with a pin, an incident and responds replays from its saved text', () => {
    const run = closed([faulty], ['monitoring']);
    const saved = parseSave(JSON.stringify(run.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(run.digest);
  });
});

describe('the rows and the input', () => {
  const row = (cuts: Record<string, number>) => () => checkRow(partRow({ kind: 'cutter', role: 'controller', cuts }));

  test('a cut names a stage and leaves a share above 0 and up to 1', () => {
    expect(row({ detect: 1 })).not.toThrow();
    expect(row({ nope: 0.5 })).toThrow('stage of an incident');
    expect(row({ detect: 0 })).toThrow('share');
    expect(row({ detect: 1.5 })).toThrow('share');
  });

  test('the catalog cuts detect with monitoring and mitigate with rollback and feature flags', () => {
    const cuts = (kind: string) => Object.keys(RULES.parts.get(kind)!.cuts);
    expect(cuts('monitoring')).toEqual(['detect']);
    expect(cuts('rollback')).toEqual(['mitigate']);
    expect(cuts('feature flags')).toEqual(['mitigate']);
  });

  test('a traffic pin is a whole number of users of at least 0, and pinning the same count again is refused', () => {
    expect(parseCommand({ type: 'traffic', users: 5 })).toEqual({ type: 'traffic', users: 5 });
    for (const users of [-1, 1.5, '5', null]) expect(parseCommand({ type: 'traffic', users })).toBeNull();
    const run = new Run(RULES, 1);
    expect(run.submit({ type: 'traffic', users: -1 })).toBe(false);
    expect(run.submit({ type: 'traffic', users: 5 })).toBe(true);
    expect(run.submit({ type: 'traffic', users: 5 })).toBe(false);
    expect(run.inputs).toHaveLength(1);
  });
});

describe('play', () => {
  const live = (users: number) =>
    play(RULES, { layout: LAYOUTS.find(l => l.name === 'live')!, bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1, users, deck: false });
  const value = (lines: string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));

  test('live prints more incidents at ten times the users, closes none by itself, and replays', () => {
    const few = live(1000);
    const many = live(10000);
    expect(value(few.lines, 'users')).toBe(1000);
    expect(value(many.lines, 'incidents')).toBeGreaterThan(value(few.lines, 'incidents'));
    expect(value(many.lines, 'incidents closed')).toBe(0);
    expect(value(many.lines, 'incidents open')).toBe(value(many.lines, 'incidents'));
    expect(few.replayMatches && many.replayMatches).toBe(true);
  });
});
