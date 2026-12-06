import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { INCIDENT, crashChance, crashDefects, down } from '../../src/engine/incident';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { productionReadings, readings } from '../../src/engine/readings';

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
const numbers = (text: string | number) => String(text).split(', ').map(Number);

interface Build {
  /** Changes that wait for the one deploy, which fires at minute 60. */
  changes: number;
  /** Kinds of part to place beside the factory, in order. */
  parts?: string[];
  /** Users pinned; none are pinned when absent, and a run with no market has none. */
  users?: number;
}

/**
 * A deploy (part 1) that fires every 60 minutes, a production (part 2) and a fixture (part 3) that
 * makes `changes` merged changes, one a minute, each with a hidden correctness defect. The deck is off.
 */
function build(seed: number, { changes, parts = [], users }: Build): Run {
  const run = openRun(new Run(RULES, seed));
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 1, setting: 'fires', value: 2 },
    { type: 'set', id: 1, setting: 'every', value: 60 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 3, setting: 'item', value: 1 },
    { type: 'set', id: 3, setting: 'every', value: 1 },
    { type: 'set', id: 3, setting: 'count', value: changes },
    { type: 'set', id: 3, setting: 'merged', value: 1 },
    { type: 'set', id: 3, setting: 'correctness', value: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'changes', to: 1, toPort: 'in' },
  );
  if (users !== undefined) send(run, { type: 'traffic', users });
  for (const kind of parts) send(run, { type: 'place', kind, x: 0, y: 900 });
  return run;
}

/** The release has gone live by now, whichever way it went. */
const LIVE = 200;

/** Runs `build` on seeds from 1 until a release crashes; returns that run, stopped just after the crash. */
function crashed(options: Build): Run {
  for (let seed = 1; seed <= 400; seed++) {
    const run = build(seed, options);
    runTo(run, LIVE);
    if (events(run, 'incident', 'opened').length === 0) continue;
    const again = build(seed, options);
    runTo(again, events(run, 'incident', 'opened')[0]!.t + 1);
    return again;
  }
  throw new Error('no seed crashed the release');
}

/** How many of the seeds from 1 to `seeds` crash their one release. */
function crashes(options: Build, seeds: number): number {
  let failed = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const run = build(seed, options);
    runTo(run, LIVE);
    failed += Number(read(run)['deploys failed']);
  }
  return failed;
}

describe('the chance a release crashes', () => {
  test('rises with the features already live, the size of the release and the defects it carries', () => {
    expect(crashChance(10, 1, 0)).toBeGreaterThan(crashChance(1, 1, 0));
    expect(crashChance(5, 10, 0)).toBeGreaterThan(crashChance(5, 1, 0));
    expect(crashChance(5, 1, 3)).toBeGreaterThan(crashChance(5, 1, 0));
    expect(crashChance(1e9, 100, 100)).toBeLessThanOrEqual(1);
  });

  test('a product of 30 features is clearly more fragile than one of 5, and an empty one can still crash', () => {
    for (const defects of [0, 1]) expect(crashChance(30, 1, defects)).toBeGreaterThan(2 * crashChance(5, 1, defects));
    expect(crashChance(0, 1, 0)).toBeGreaterThan(0);
    expect(crashChance(0, 1, 0)).toBeLessThan(0.05);
  });

  test('counts only the correctness and operability defects a release carries', () => {
    const quality = (correctness: number, fit: number, operability: number, maintainability: number) => ({
      quality: { correctness, fit, operability, maintainability },
    });
    expect(crashDefects([])).toBe(0);
    expect(crashDefects([quality(1, 0, 1, 0)])).toBe(0);
    expect(crashDefects([quality(0, 0, 1, 0), quality(0, 1, 0, 1), quality(1, 1, 1, 1)])).toBe(3);
  });

  test('a release of ten changes fails more often than a release of one, on the same seeds', () => {
    const one = crashes({ changes: 1 }, 300);
    const ten = crashes({ changes: 10 }, 300);
    expect(one).toBeGreaterThan(0);
    expect(ten).toBeGreaterThan(one);
  });

  test('has no users in it: the same releases crash with nobody signed up and with a crowd', () => {
    const at = (users: number) => {
      const out: number[] = [];
      for (let seed = 1; seed <= 60; seed++) {
        const run = build(seed, { changes: 10, users });
        runTo(run, LIVE);
        out.push(Number(read(run)['deploys failed']));
      }
      return out;
    };
    const none = at(0);
    expect(none.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    expect(at(1e9)).toEqual(none);
  });
});

describe('a deploy that crashes', () => {
  test('opens an incident in its first stage and takes production down from that minute, with nobody signed up', () => {
    const run = crashed({ changes: 10, users: 0 });
    expect(run.world.production.incidents.size).toBe(1);
    const [incident] = run.world.production.incidents.values();
    expect(incident).toMatchObject({ stage: 0, defect: null, outside: null, crash: { size: 10 } });
    expect(read(run)).toMatchObject({ 'deploys failed': 1, deploys: 1, incidents: 1, 'incidents open': 1, users: 0, features: 10 });
    expect(down(run.world)).toBe(true);
    expect(productionReadings(run.world)).toContainEqual({ key: 'production', value: 'down' });
    // The release still shipped, and the defects it carried are still in production, latent.
    expect(read(run)['latent defects']).toBe(10);
    const [opened] = events(run, 'incident', 'opened');
    expect(opened!.data).toMatchObject({ crash: true, size: 10, users: 0 });
    expect(opened!.data.release).toBe(incident!.crash!.release);
  });

  test('is found through churn after the full detect stage, and much sooner by monitoring', () => {
    const detected = (parts: string[]) => {
      const run = crashed({ changes: 10, users: 0, parts });
      runTo(run, run.world.t + DAY * 5);
      return events(run, 'incident', 'stage').map(e => [e.data.stage, e.data.by, e.data.minutes]);
    };
    expect(detected([])).toEqual([['detect', 'churn', INCIDENT.detect]]);
    expect(detected(['monitoring'])).toEqual([['detect', 'monitoring', Math.round(INCIDENT.detect * 0.02)]]);
  });

  test('stays down until it is mitigated, takes four responds to close, and rollback shortens mitigate', () => {
    const closed = (parts: string[]) => {
      const run = crashed({ changes: 10, users: 0, parts });
      runTo(run, run.world.t + DAY * 5);
      const id = [...run.world.production.incidents.keys()][0]!;
      expect(down(run.world)).toBe(true);
      const respond: Command = { type: 'act', act: 'respond', args: { incident: id } };
      send(run, respond);
      runTo(run, run.world.t + DAY * 2);
      expect(run.world.production.incidents.get(id)!.stage).toBe(2);
      expect(down(run.world)).toBe(true);
      send(run, respond);
      runTo(run, run.world.t + DAY * 2);
      expect(run.world.production.incidents.get(id)!.stage).toBe(3);
      expect(down(run.world)).toBe(false);
      send(run, respond, respond);
      runTo(run, run.world.t + DAY * 2);
      expect(read(run)).toMatchObject({ 'incidents open': 0, 'incidents closed': 1 });
      const closing = events(run, 'incident', 'closed')[0]!;
      expect(closing.data).toMatchObject({ crash: true });
      return events(run, 'act started')
        .filter(e => e.data.act === 'respond')
        .map(e => e.data.minutes as number);
    };
    const plain = closed([]);
    const rollback = closed(['rollback']);
    // Ten changes take longer to diagnose than one.
    expect(plain[0]).toBeGreaterThan(INCIDENT.diagnose);
    expect(plain[1]).toBe(INCIDENT.mitigate);
    expect(rollback[1]).toBeLessThan(plain[1]!);
    expect(rollback[0]).toBe(plain[0]!);
  });

  test('teaches a postmortem nothing: it has no defect class', () => {
    const run = crashed({ changes: 10, users: 0, parts: ['postmortem'] });
    runTo(run, run.world.t + DAY * 5);
    const id = [...run.world.production.incidents.keys()][0]!;
    for (let i = 0; i < 4; i++) send(run, { type: 'act', act: 'respond', args: { incident: id } });
    runTo(run, run.world.t + DAY * 5);
    expect(read(run)).toMatchObject({ 'incidents closed': 1, 'permanent checks': 0 });
    expect(events(run, 'check')).toHaveLength(0);
  });

  test('its run replays from the saved text', () => {
    const run = crashed({ changes: 10, users: 0, parts: ['monitoring'] });
    runTo(run, run.world.t + DAY);
    const saved = parseSave(JSON.stringify(run.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(run.digest);
  });
});

describe('incidents by month', () => {
  test('is none before the first minute and counts every incident in the month it opened', () => {
    const run = openRun(new Run(RULES, 1));
    expect(read(run)['incidents by month']).toBe('none');
    send(run, ...LAYOUTS.find(l => l.name === 'live')!.inputs, { type: 'traffic', users: 10000 });
    runTo(run, 75 * DAY);
    const months = numbers(read(run)['incidents by month']!);
    expect(months).toHaveLength(3);
    expect(months.reduce((a, b) => a + b, 0)).toBe(read(run).incidents as number);
    expect(months.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe('the clicker on prompt-deploy', () => {
  const layout = LAYOUTS.find(l => l.name === 'prompt-deploy')!;
  const clicker = BOTS.find(b => b.name === 'clicker')!;

  function play(days: number): Run {
    const run = openRun(new Run(RULES, 1));
    for (const command of layout.inputs) send(run, command);
    const policy = clicker.start();
    while (run.world.t < days * DAY && run.world.ended === null) {
      for (const command of policy(run.world)) run.submit(command);
      run.step();
    }
    return run;
  }

  const run = play(80);

  /** Deploys that went live, and those that crashed, between minutes `from` and `to`. */
  function share(from: number, to: number): { deploys: number; failed: number } {
    const within = (t: number) => t >= from && t < to;
    return {
      deploys: events(run, 'deploy', 'live').filter(e => within(e.t)).length,
      failed: events(run, 'incident', 'opened').filter(e => within(e.t) && e.data.crash === true).length,
    };
  }

  test('mostly ships clean in the first weeks and fails more often as the product grows', () => {
    const early = share(0, 14 * DAY);
    const late = share(50 * DAY, 80 * DAY);
    expect(early.deploys).toBeGreaterThan(20);
    expect(early.failed / early.deploys).toBeLessThan(0.1);
    expect(late.deploys).toBeGreaterThan(20);
    expect(late.failed / late.deploys).toBeGreaterThan(2 * (early.failed / early.deploys));
  });

  test('fails deploys with the first month opening fewer incidents than the last', () => {
    expect(Number(read(run)['deploys failed'])).toBeGreaterThan(0);
    const months = numbers(read(run)['incidents by month']!);
    expect(months.length).toBeGreaterThanOrEqual(3);
    expect(months.at(-1)!).toBeGreaterThan(months[0]!);
  });
});
