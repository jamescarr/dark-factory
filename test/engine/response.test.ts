import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { INCIDENT } from '../../src/engine/incident';
import type { Command } from '../../src/engine/input';
import type { QualityField } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings, waitingReadings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
// Enough users that a latent defect fires on the first day it is dealt.
const CROWD = 1e9;
const COST = RULES.parts.get('responder')!.cost;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const stages = (run: Run) => events(run, 'incident', 'stage').map(e => [e.data.id, e.data.stage, e.data.by]);

const faulty: { quality: Partial<Record<QualityField, number>> } = { quality: { correctness: 0 } };

/**
 * A deploy (part 1) that fires on merge, a production (part 2) and one fixture per spec, each making
 * one merged change for the deploy; then `parts` beside them, from part 3 + the specs. The deck is off.
 */
function build(specs: (typeof faulty)[], parts: string[]): Run {
  const run = openRun(new Run(RULES, 1));
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'traffic', users: CROWD },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 1, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
  );
  for (const { quality } of specs) {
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

/** `monitoring` and `responder` placed after the one fixture: parts 4 and 5. */
const MONITORING = 4;
const RESPONDER = 5;
const wired = (specs = [faulty]): Run => {
  const run = build(specs, ['monitoring', 'responder']);
  const [mon, res] = [run.world.nextPartId - 2, run.world.nextPartId - 1];
  send(run, { type: 'wire', from: mon, fromPort: 'alert', to: res, toPort: 'alert' });
  return run;
};
const fund = (amount: number): Command => ({ type: 'fund', tank: 'reserve', amount });

const FOUR_STAGES = [
  ['diagnose', 'responder'],
  ['mitigate', 'responder'],
  ['fix', 'responder'],
  ['learn', 'responder'],
];

describe('a responder', () => {
  test('with monitoring wired to it and a funded reserve closes an incident with no act, drawing a stage of tokens at a time', () => {
    const run = wired();
    send(run, fund(1000));
    runTo(run, 5 * DAY);
    expect(stages(run).map(([, stage, by]) => [stage, by])).toEqual([['detect', 'monitoring'], ...FOUR_STAGES]);
    expect(read(run)).toMatchObject({
      'incidents closed': 1,
      'incidents open': 0,
      acts: 0,
      'stages by responder': 4,
      'response tokens': 4 * COST,
      'reserve tank': 1000 - 4 * COST,
      'incidents waiting for a hand': 0,
    });
    // Each stage took the time the board leaves it.
    const minutes = events(run, 'incident', 'stage').map(e => e.data.minutes);
    expect(minutes.slice(1)).toEqual([INCIDENT.diagnose, INCIDENT.mitigate, INCIDENT.fix, INCIDENT.learn]);
    const billed = events(run, 'cost').filter(e => e.data.source === 'responder');
    expect(billed.map(e => [e.data.account, e.data.amount])).toEqual(Array(4).fill(['tokens', COST]));
  });

  test('is told by a signal on the wire: 1 when the incident is found, 0 when it has closed', () => {
    const run = wired();
    send(run, fund(1000));
    runTo(run, 5 * DAY);
    const signals = events(run, 'signal');
    expect(signals.map(e => [e.data.part, e.data.port, e.data.value])).toEqual([
      [RESPONDER, 'alert', 1],
      [RESPONDER, 'alert', 0],
    ]);
    expect(signals[0]!.t).toBeLessThan(signals[1]!.t);
    expect(run.world.stations.get(RESPONDER)!.signals.get('alert')).toBe(0);
  });

  test('with the reserve empty does nothing and the incident waits for the player, who can respond by hand', () => {
    const run = wired();
    runTo(run, 5 * DAY);
    expect(stages(run).map(([, stage, by]) => [stage, by])).toEqual([['detect', 'monitoring']]);
    expect(read(run)).toMatchObject({ 'incidents closed': 0, 'incidents open': 1, 'response tokens': 0, 'incidents waiting for a hand': 1 });
    expect(waitingReadings(run.world).map(r => [r.what, r.state, r.ids])).toEqual([['incident', 'diagnose', [1]]]);
    send(run, { type: 'act', act: 'respond', args: { incident: 1 } });
    runTo(run, 8 * DAY);
    expect(stages(run).map(([, stage, by]) => [stage, by])).toEqual([['detect', 'monitoring'], ['diagnose', 'hand']]);
  });

  test('works again when the reserve is funded, and stops where the reserve runs out', () => {
    const run = wired();
    send(run, fund(2 * COST));
    runTo(run, 5 * DAY);
    expect(stages(run).map(([, stage, by]) => [stage, by])).toEqual([['detect', 'monitoring'], ...FOUR_STAGES.slice(0, 2)]);
    expect(read(run)).toMatchObject({ 'reserve tank': 0, 'incidents open': 1, 'incidents waiting for a hand': 1 });
    send(run, fund(2 * COST));
    runTo(run, 6 * DAY);
    expect(read(run)).toMatchObject({ 'incidents closed': 1, 'reserve tank': 0, acts: 0 });
  });

  test('is not triggered without an alert: monitoring not wired to it, or no monitoring at all', () => {
    const unwired = build([faulty], ['monitoring', 'responder']);
    send(unwired, fund(1000));
    runTo(unwired, 5 * DAY);
    expect(read(unwired)).toMatchObject({ 'incidents open': 1, 'response tokens': 0, 'incidents waiting for a hand': 1 });
    const alone = build([faulty], ['responder']);
    send(alone, fund(1000));
    runTo(alone, 5 * DAY);
    // Found through churn, and still nobody comes.
    expect(stages(alone).map(([, stage, by]) => [stage, by])).toEqual([['detect', 'churn']]);
    expect(read(alone)).toMatchObject({ 'incidents open': 1, 'response tokens': 0, 'reserve tank': 1000 });
  });

  test('leaves a stage the player has queued a respond for, and takes the stage after it', () => {
    const run = build([faulty], ['monitoring', 'responder']);
    send(run, fund(1000));
    while (run.world.production.incidents.get(1)?.stage !== 1) run.step();
    send(run, { type: 'act', act: 'respond', args: { incident: 1 } }, { type: 'wire', from: MONITORING, fromPort: 'alert', to: RESPONDER, toPort: 'alert' });
    runTo(run, 6 * DAY);
    expect(stages(run).map(([, stage, by]) => [stage, by])).toEqual([
      ['detect', 'monitoring'],
      ['diagnose', 'hand'],
      ['mitigate', 'responder'],
      ['fix', 'responder'],
      ['learn', 'responder'],
    ]);
    expect(read(run)['response tokens']).toBe(3 * COST);
  });

  test('refuses the player a respond on a stage it is working', () => {
    const run = wired();
    send(run, fund(1000));
    while (events(run, 'incident', 'response').length === 0) run.step();
    expect(run.submit({ type: 'act', act: 'respond', args: { incident: 1 } })).toBe(false);
    expect(waitingReadings(run.world)).toEqual([]);
    const on = BOTS.find(b => b.name === 'on-call')!.start();
    expect(on(run.world)).toEqual([]);
    runTo(run, 5 * DAY);
    expect(read(run)).toMatchObject({ 'incidents closed': 1, acts: 0 });
  });

  test('taken off the board mid-stage frees the incident for the player; the tokens it drew stay spent', () => {
    const run = wired();
    send(run, fund(1000));
    while (events(run, 'incident', 'response').length === 0) run.step();
    send(run, { type: 'remove', id: RESPONDER });
    expect(run.world.production.incidents.get(1)!.responder).toBeNull();
    expect(read(run)).toMatchObject({ 'reserve tank': 1000 - COST, 'incidents waiting for a hand': 1 });
    send(run, { type: 'act', act: 'respond', args: { incident: 1 } });
    runTo(run, 5 * DAY);
    expect(stages(run).map(([, , by]) => by)).toEqual(['monitoring', 'hand']);
  });

  test('works one incident at a time, in the order they were found, and closes them all', () => {
    const run = wired([faulty, faulty]);
    send(run, fund(1000));
    runTo(run, 20 * DAY);
    expect(read(run)).toMatchObject({ incidents: 2, 'incidents closed': 2, acts: 0, 'stages by responder': 8 });
    const responses = events(run, 'incident', 'response');
    expect(responses).toHaveLength(8);
    for (let i = 1; i < responses.length; i++) {
      expect(responses[i]!.t).toBeGreaterThanOrEqual(responses[i - 1]!.t + (responses[i - 1]!.data.minutes as number));
    }
    // The older incident is taken first.
    expect(responses[0]!.data.id).toBe(1);
  });

  test('a run with a response replays from its saved text', () => {
    const run = wired();
    send(run, fund(1000));
    runTo(run, 5 * DAY);
    const saved = parseSave(JSON.stringify(run.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(run.digest);
  });
});

describe('the rows', () => {
  const bad = (spec: Parameters<typeof partRow>[0]) => () => checkRow(partRow(spec));
  const signalIn = { name: 'alert', dir: 'in', carries: 'signal', queue: 1 } as const;
  const signalOut = { name: 'alert', dir: 'out', carries: 'signal' } as const;

  test('a part that alerts has a signal output, and one that responds takes signals, a slot and tokens', () => {
    expect(bad({ kind: 'x', role: 'sensor', alerts: true, ports: [signalOut] })).not.toThrow();
    expect(bad({ kind: 'x', role: 'sensor', alerts: true })).toThrow('a part that alerts has a signal output');
    const responds = { kind: 'x', role: 'controller', responds: true, ports: [signalIn], capacity: 1, cost: 5 } as const;
    expect(bad(responds)).not.toThrow();
    expect(bad({ ...responds, ports: [] })).toThrow('a part that responds takes signals');
    expect(bad({ ...responds, capacity: 0 })).toThrow('at least one incident');
    expect(bad({ ...responds, cost: 0 })).toThrow('draws tokens');
    expect(bad({ ...responds, account: 'cloud' })).toThrow('draws tokens');
  });

  test('the catalog: monitoring alerts, the responder responds, and nothing else does either', () => {
    const rows = [...RULES.parts.values()];
    expect(rows.filter(r => r.alerts).map(r => r.kind)).toEqual(['monitoring']);
    expect(rows.filter(r => r.responds).map(r => r.kind)).toEqual(['responder']);
  });
});

describe('play', () => {
  const layout = LAYOUTS.find(l => l.name === 'live-responder')!;
  const idle = BOTS.find(b => b.name === 'idle')!;
  const value = (lines: string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));

  test('live-responder closes incidents with no acts; the same factory with the reserve unfunded closes none', () => {
    const funded = play(RULES, { layout, bot: idle, days: 90, seed: 1 });
    expect(value(funded.lines, 'incidents closed')).toBeGreaterThan(0);
    expect(value(funded.lines, 'acts')).toBe(0);
    expect(funded.lines).toContain('replay: match');
    const unfunded = play(RULES, {
      layout: { name: layout.name, inputs: layout.inputs.filter(c => c.type !== 'fund') },
      bot: idle,
      days: 90,
      seed: 1,
    });
    expect(value(unfunded.lines, 'incidents')).toBeGreaterThan(0);
    expect(value(unfunded.lines, 'incidents closed')).toBe(0);
    expect(value(unfunded.lines, 'incidents waiting for a hand')).toBeGreaterThan(0);
    expect(unfunded.replayMatches).toBe(true);
  });
});
