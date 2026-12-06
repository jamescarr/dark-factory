import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { STRATEGIES, STRATEGY, strategyOf } from '../../src/engine/deploy';
import { INCIDENT, down, outage } from '../../src/engine/incident';
import type { Command } from '../../src/engine/input';
import type { GameEvent } from '../../src/engine/log';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, passPorts } from '../../src/engine/part';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { doraOf } from '../../src/engine/systems/dora';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

describe('the lint and staging rows', () => {
  const unit = RULES.parts.get('unit tests')!;
  const lint = RULES.parts.get('lint')!;
  const staging = RULES.parts.get('staging')!;

  test('lint is a cheap gate on a lens of its own that sees upkeep the unit tests miss, and almost never fails a clean change', () => {
    expect(lint).toMatchObject({ role: 'gate', lens: 'lint' });
    expect(lint.lens).not.toBe(unit.lens);
    expect(lint.catchRates.maintainability).toBeGreaterThan(unit.catchRates.maintainability);
    expect(lint.catchRates.correctness).toBeGreaterThan(0);
    expect(lint.falsePositiveRate).toBeLessThanOrEqual(unit.falsePositiveRate);
    expect(lint.cost).toBeLessThan(unit.cost);
    expect(lint.time).toBeLessThan(unit.time);
    expect(lint.rent).toBeGreaterThan(0);
  });

  test('staging takes releases and pulls changes out of them, and sees the operability faults the unit tests cannot', () => {
    expect(staging.ports.filter(p => p.dir === 'in').map(p => p.carries)).toEqual(['release']);
    expect(staging.ports.find(p => p.name === 'done')?.carries).toBe('release');
    expect(staging.ports.find(p => p.name === 'failed')?.carries).toBe('change');
    expect(staging.catchRates.operability).toBeGreaterThan(unit.catchRates.operability);
    expect(staging.cost).toBeGreaterThan(0);
    expect(staging.rent).toBeGreaterThan(0);
  });

  test('a row that looks at releases must send releases out of done and the changes it pulls out of failed', () => {
    const release = (done: 'release' | 'change', failed: 'release' | 'change') =>
      partRow({
        kind: 'g',
        role: 'gate',
        lens: 'x',
        ports: [
          { name: 'in', dir: 'in', carries: 'release', queue: 1 },
          { name: 'done', dir: 'out', carries: done },
          { name: 'failed', dir: 'out', carries: failed },
          { name: 'gave up', dir: 'out', carries: done },
        ],
      });
    expect(() => checkRow(release('release', 'change'))).not.toThrow();
    expect(() => checkRow(release('change', 'change'))).toThrow('sends releases out of done');
    expect(() => checkRow(release('release', 'release'))).toThrow('out of failed');
  });
});

describe('the deploy strategy setting', () => {
  test('the deploy row offers all at once, canary and blue-green, in that order, starting at all at once', () => {
    const setting = RULES.parts.get('deploy')!.settings.find(s => s.name === 'strategy')!;
    expect(setting).toEqual(STRATEGY);
    expect(setting.options).toEqual(['all at once', 'canary', 'blue-green']);
    expect(setting.value).toBe(0);
  });

  test('only a part that deploys has one, on the grid the strategies make', () => {
    expect(() => checkRow(partRow({ kind: 'g', role: 'gate', lens: 'x', ports: passPorts('change', 1, true), settings: [STRATEGY] }))).toThrow(
      'only a part that deploys',
    );
    const deploy = RULES.parts.get('deploy')!;
    const wrong = { ...STRATEGY, max: STRATEGY.max + 1 };
    expect(() => checkRow({ ...deploy, settings: [...deploy.settings.filter(s => s.name !== 'strategy'), wrong] })).toThrow('strategy runs from');
  });

  test('the safer the strategy, the fewer users a bad release harms and the quicker it is mitigated, and the more it costs in rent', () => {
    const [all, canary, blueGreen] = STRATEGIES;
    expect(all).toMatchObject({ share: 1, mitigate: 1, rent: 0 });
    expect(canary!.share).toBeGreaterThan(0);
    expect(canary!.share).toBeLessThan(1);
    expect(blueGreen!.share).toBe(0);
    expect(canary!.mitigate).toBeLessThan(all!.mitigate);
    expect(blueGreen!.mitigate).toBeLessThan(canary!.mitigate);
    expect(canary!.rent).toBeGreaterThan(all!.rent);
    expect(blueGreen!.rent).toBeGreaterThan(canary!.rent);
    expect(strategyOf(undefined)).toBe(all!);
    expect(strategyOf(99)).toBe(all!);
  });

  test('its rent shows in the monthly rent reading, and a bad index is refused', () => {
    const run = openRun(new Run(RULES, 1));
    send(run, { type: 'place', kind: 'deploy', x: 0, y: 0 });
    const own = Number(read(run).rent);
    expect(own).toBe(RULES.parts.get('deploy')!.rent);
    send(run, { type: 'set', id: 1, setting: 'strategy', value: 1 });
    expect(Number(read(run).rent) - own).toBe(STRATEGIES[1]!.rent);
    send(run, { type: 'set', id: 1, setting: 'strategy', value: 2 });
    expect(Number(read(run).rent) - own).toBe(STRATEGIES[2]!.rent);
    expect(run.submit({ type: 'set', id: 1, setting: 'strategy', value: 3 })).toBe(false);
  });
});

interface Build {
  /** Strategy index to set on the deploy; the default when absent. */
  strategy?: number;
  /** Kinds of part to place beside the factory, in order. */
  parts?: string[];
}

/**
 * A deploy (part 1) that fires every 60 minutes, a production (part 2) and a fixture (part 3) that
 * makes ten merged changes, one a minute, each with a hidden correctness defect, so the one release
 * is a big one. The deck is off and nobody is signed up.
 */
function build(seed: number, { strategy, parts = [] }: Build = {}): Run {
  const run = openRun(new Run(RULES, seed));
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'traffic', users: 0 },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 1, setting: 'fires', value: 2 },
    { type: 'set', id: 1, setting: 'every', value: 60 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 3, setting: 'item', value: 1 },
    { type: 'set', id: 3, setting: 'every', value: 1 },
    { type: 'set', id: 3, setting: 'count', value: 10 },
    { type: 'set', id: 3, setting: 'merged', value: 1 },
    { type: 'set', id: 3, setting: 'correctness', value: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'changes', to: 1, toPort: 'in' },
  );
  if (strategy) send(run, { type: 'set', id: 1, setting: 'strategy', value: strategy });
  for (const kind of parts) send(run, { type: 'place', kind, x: 0, y: 900 });
  return run;
}

/** The run stopped one minute after the first seed's release crashed; the crash is the same whatever the strategy. */
function crashed(options: Build): Run {
  for (let seed = 1; seed <= 400; seed++) {
    const run = build(seed, options);
    runTo(run, 200);
    const [opened] = events(run, 'incident', 'opened');
    if (!opened) continue;
    const again = build(seed, options);
    runTo(again, opened.t + 1);
    return again;
  }
  throw new Error('no seed crashed the release');
}

describe('a crashed release, by deploy strategy', () => {
  const harm = (strategy: number) => {
    const run = crashed({ strategy });
    const start = run.world.t;
    const share = outage(run.world);
    runTo(run, start + 1000);
    return { share, minutes: Number(read(run)['outage minutes']), down: down(run.world), run };
  };

  test('harms every user all at once, a tenth with a canary and nobody blue-green, while it is unmitigated', () => {
    const all = harm(0);
    const canary = harm(1);
    const blueGreen = harm(2);
    expect([all.share, canary.share, blueGreen.share]).toEqual([1, STRATEGIES[1]!.share, 0]);
    expect([all.down, canary.down, blueGreen.down]).toEqual([true, false, false]);
    // The same crash, the same minutes: the outage counts the share of the users it reached.
    expect(all.minutes).toBeGreaterThan(900);
    expect(canary.minutes).toBe(Math.round(all.minutes * STRATEGIES[1]!.share));
    expect(blueGreen.minutes).toBe(0);
  });

  test('is detected the same way and opens the same incident under every strategy', () => {
    const opened = [0, 1, 2].map(strategy => events(crashed({ strategy }), 'incident', 'opened')[0]!);
    expect(new Set(opened.map(e => e.t)).size).toBe(1);
    expect(opened.map(e => e.data.release)).toEqual([opened[0]!.data.release, opened[0]!.data.release, opened[0]!.data.release]);
    expect(opened[0]!.data.strategy).toBeUndefined();
    expect(opened[1]!.data.strategy).toBe('canary');
    expect(opened[2]!.data.strategy).toBe('blue-green');
  });

  test('the defects it leaves latent remember how the release went out', () => {
    for (const strategy of [0, 1, 2]) {
      const run = crashed({ strategy });
      expect(run.world.production.latent.size).toBe(10);
      expect([...run.world.production.latent.values()].every(d => d.strategy === strategy)).toBe(true);
    }
  });

  test('takes a hand less time to mitigate the safer the strategy', () => {
    const mitigate = (strategy: number) => {
      const run = crashed({ strategy });
      runTo(run, run.world.t + 5 * DAY);
      const id = [...run.world.production.incidents.keys()][0]!;
      const respond: Command = { type: 'act', act: 'respond', args: { incident: id } };
      send(run, respond);
      runTo(run, run.world.t + 2 * DAY);
      send(run, respond);
      runTo(run, run.world.t + 2 * DAY);
      return events(run, 'act started')
        .filter(e => e.data.act === 'respond')
        .map(e => e.data.minutes as number)[1]!;
    };
    expect(mitigate(0)).toBe(INCIDENT.mitigate);
    expect(mitigate(1)).toBe(Math.round(INCIDENT.mitigate * STRATEGIES[1]!.mitigate));
    expect(mitigate(2)).toBe(Math.round(INCIDENT.mitigate * STRATEGIES[2]!.mitigate));
  });
});

describe('a release that goes live after a crash', () => {
  /** A second fixture, placed after the parts the run has, sends one clean change to the deploy. */
  const followUp = (run: Run): Command[] => {
    const id = run.world.nextPartId;
    return [
      { type: 'place', kind: 'fixture', x: 0, y: 300 },
      { type: 'set', id, setting: 'item', value: 1 },
      { type: 'set', id, setting: 'count', value: 1 },
      { type: 'set', id, setting: 'every', value: 1 },
      { type: 'set', id, setting: 'merged', value: 1 },
      { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' },
    ];
  };
  const stages = (run: Run) => events(run, 'incident', 'stage').map(e => [e.data.stage, e.data.by]);

  test('puts right an incident that was detected: diagnose and mitigate are done by the redeploy, and production is up', () => {
    const run = crashed({ parts: ['monitoring'] });
    // Monitoring finds the incident well inside the hour; nothing is placed beside it to respond.
    runTo(run, run.world.t + 59);
    expect(stages(run)).toEqual([['detect', 'monitoring']]);
    expect(down(run.world)).toBe(true);
    send(run, ...followUp(run));
    runTo(run, run.world.t + 3 * 60);
    expect(read(run)).toMatchObject({ deploys: 2, 'deploys failed': 1 });
    expect(stages(run)).toEqual([['detect', 'monitoring'], ['diagnose', 'redeploy'], ['mitigate', 'redeploy']]);
    expect(down(run.world)).toBe(false);
    // Fix and learn are still the player's: the incident is open until a hand closes it.
    expect(read(run)).toMatchObject({ 'incidents open': 1, 'incidents closed': 0 });
    const [incident] = run.world.production.incidents.values();
    expect(incident!.stage).toBe(3);
  });

  test('leaves an incident nobody has detected yet as it is, and it stays down', () => {
    const run = crashed({});
    send(run, ...followUp(run));
    runTo(run, run.world.t + 3 * 60);
    expect(read(run)).toMatchObject({ deploys: 2 });
    expect(stages(run)).toEqual([]);
    expect(down(run.world)).toBe(true);
    // Found through churn later, it stays down: only a release that lands after that puts it right.
    runTo(run, run.world.t + 3 * DAY);
    expect(stages(run)).toEqual([['detect', 'churn']]);
    expect(down(run.world)).toBe(true);
  });

  test('leaves an incident a hand has a respond queued for to that hand', () => {
    const run = crashed({ parts: ['monitoring'] });
    runTo(run, run.world.t + 59);
    const id = [...run.world.production.incidents.keys()][0]!;
    send(run, { type: 'act', act: 'respond', args: { incident: id } }, ...followUp(run));
    runTo(run, run.world.t + 4 * 60);
    expect(read(run)).toMatchObject({ deploys: 2 });
    expect(stages(run).filter(([, by]) => by === 'redeploy')).toEqual([]);
  });
});

describe('staging in front of production', () => {
  /** A fixture (1) makes `count` merged changes with a hidden operability fault, one every 100 minutes; each is deployed at once. */
  function stage(seed: number, withStaging: boolean, count = 40): Run {
    const run = openRun(new Run(RULES, seed));
    send(
      run,
      { type: 'deck', dealt: false },
      { type: 'traffic', users: 0 },
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'place', kind: 'production', x: 720, y: 0 },
      ...(withStaging ? ([{ type: 'place', kind: 'staging', x: 480, y: 0 }] as const) : []),
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 100 },
      { type: 'set', id: 1, setting: 'count', value: count },
      { type: 'set', id: 1, setting: 'merged', value: 1 },
      { type: 'set', id: 1, setting: 'operability', value: 0 },
      { type: 'set', id: 2, setting: 'fires', value: 1 },
      { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
      ...(withStaging
        ? ([
            { type: 'wire', from: 2, fromPort: 'done', to: 4, toPort: 'in' },
            { type: 'wire', from: 4, fromPort: 'done', to: 3, toPort: 'in' },
          ] as const)
        : ([{ type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' }] as const)),
    );
    runTo(run, 100 * count + 500);
    return run;
  }

  const without = stage(1, false);
  const staged = stage(1, true);

  test('keeps faulty changes from going live: fewer defects reach production than without it, on the same seed', () => {
    expect(read(without)).toMatchObject({ features: 40, 'latent defects': 40 });
    const live = Number(read(staged).features);
    expect(live).toBeLessThan(40);
    expect(live).toBeGreaterThan(0);
    expect(read(staged)['latent defects']).toBe(live);
  });

  test('pulls each caught change out of its release, unmerged and with a failure report, and holds it for the player', () => {
    const pulled = events(staged, 'item', 'pulled');
    expect(pulled.length).toBe(40 - Number(read(staged).features));
    expect(Number(read(staged).caught)).toBe(pulled.length);
    const station = staged.world.stations.get(4)!;
    const held = station.outlets.get('failed')!.items;
    expect(held.length).toBe(pulled.length);
    for (const id of held) {
      const change = staged.world.items.get(id);
      expect(change).toMatchObject({ type: 'change', merged: false });
      if (change?.type !== 'change') throw new Error('a pulled change is a change');
      expect(change.report).toMatchObject({ attempt: change.attempt, fields: ['operability'] });
    }
    // Every pulled change was caught on the release it was in, and its release was the only change in it.
    for (const e of pulled) expect(events(staged, 'item', 'caught').some(c => c.data.id === e.data.id && c.data.part === 4)).toBe(true);
    expect(events(staged, 'item', 'discarded').length).toBeGreaterThan(0);
  });

  test('bills its cost on the cloud account for every release it works', () => {
    const bills = events(staged, 'cost').filter(e => e.data.source === 'staging');
    expect(bills.length).toBe(events(staged, 'deploy', 'started').length);
    expect(bills.every(e => e.data.account === 'cloud')).toBe(true);
  });

  test('a release with several changes keeps the changes it did not catch and goes on', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'deck', dealt: false },
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'place', kind: 'staging', x: 480, y: 0 },
      { type: 'place', kind: 'production', x: 720, y: 0 },
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 1 },
      { type: 'set', id: 1, setting: 'count', value: 20 },
      { type: 'set', id: 1, setting: 'merged', value: 1 },
      { type: 'set', id: 1, setting: 'operability', value: 0 },
      { type: 'set', id: 2, setting: 'fires', value: 2 },
      { type: 'set', id: 2, setting: 'every', value: 60 },
      { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
      { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
      { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    );
    runTo(run, 200);
    const pulled = events(run, 'item', 'pulled').length;
    expect(pulled).toBeGreaterThan(0);
    expect(pulled).toBeLessThan(20);
    expect(read(run)).toMatchObject({ deploys: 1, features: 20 - pulled, 'changes deployed': 20 - pulled });
  });

  test('a run with staging replays from its saved text', () => {
    const saved = parseSave(JSON.stringify(staged.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(staged.digest);
  });
});

describe('dora with a change pulled out of a release', () => {
  const ev = (t: number, kind: string, data: Record<string, number | string>): GameEvent => ({ t, kind, data });

  test('a pulled change goes back to where its lead time began and is counted when it ships in another release', () => {
    const log: GameEvent[] = [
      ev(0, 'item', { op: 'made', id: 1 }),
      ev(10, 'item', { op: 'released', id: 1, release: 9, part: 2 }),
      ev(20, 'item', { op: 'pulled', id: 1, release: 9, part: 4 }),
      ev(30, 'deploy', { op: 'live', id: 9 }),
    ];
    expect(doraOf(log, DAY).find(r => r.key === 'change lead time')?.value).toBe('none');
    log.push(ev(40, 'item', { op: 'released', id: 1, release: 10, part: 2 }), ev(100, 'deploy', { op: 'live', id: 10 }));
    expect(doraOf(log, DAY).find(r => r.key === 'change lead time')?.value).toBe(100);
  });
});

describe('the simple path as it grows', () => {
  const clicker = BOTS.find(b => b.name === 'clicker')!;

  function play(name: string, days: number, seed: number): Run {
    const run = openRun(new Run(RULES, seed));
    for (const command of LAYOUTS.find(l => l.name === name)!.inputs) send(run, command);
    const policy = clicker.start();
    while (run.world.t < days * DAY && run.world.ended === null) {
      for (const command of policy(run.world)) run.submit(command);
      run.step();
    }
    return run;
  }

  const names = ['prompt-deploy', 'prompt-deploy-gated', 'prompt-deploy-monitored', 'prompt-deploy-bluegreen'];
  const runs = Object.fromEntries(names.map(name => [name, play(name, 120, 1)])) as Record<string, Run>;
  const of = (name: string) => read(runs[name]!);
  const share = (name: string) => Number(of(name)['deploys failed']) / Number(of(name).deploys);

  test('the gates cut the share of deploys that fail without winning by shipping less', () => {
    expect(Number(of('prompt-deploy')['deploys failed'])).toBeGreaterThan(0);
    expect(share('prompt-deploy-gated')).toBeLessThan(share('prompt-deploy'));
    expect(Number(of('prompt-deploy-gated').features)).toBeGreaterThanOrEqual(Number(of('prompt-deploy').features) / 2);
    expect(Number(of('prompt-deploy-gated').caught)).toBeGreaterThan(0);
  });

  test('monitoring cuts the outage minutes, and a blue-green deploy cuts them again', () => {
    const minutes = (name: string) => Number(of(name)['outage minutes']);
    expect(minutes('prompt-deploy-monitored')).toBeLessThan(minutes('prompt-deploy-gated'));
    expect(minutes('prompt-deploy-bluegreen')).toBeLessThan(minutes('prompt-deploy-monitored'));
  });

  test('each step costs more in rent', () => {
    const rent = names.map(name => Number(of(name).rent));
    expect(rent.every((value, i) => i === 0 || value > rent[i - 1]!)).toBe(true);
  });

  test('the blue-green layout runs a blue-green deploy and nothing else changes in its factory but the strategy', () => {
    const [monitored, bluegreen] = ['prompt-deploy-monitored', 'prompt-deploy-bluegreen'].map(n => LAYOUTS.find(l => l.name === n)!.inputs);
    expect(bluegreen).toEqual([...monitored!, { type: 'set', id: 2, setting: 'strategy', value: 2 }]);
    expect(runs['prompt-deploy-bluegreen']!.world.stations.get(2)!.settings.strategy).toBe(2);
  });

  test('a gated run replays from its saved text', () => {
    const saved = parseSave(JSON.stringify(runs['prompt-deploy-bluegreen']!.save()));
    expect(saved).not.toBeNull();
    expect(restore(RULES, saved!)?.digest).toBe(runs['prompt-deploy-bluegreen']!.digest);
  });
});
