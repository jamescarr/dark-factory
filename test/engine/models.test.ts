import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { DECK } from '../../src/engine/deck';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { marketRow, type MarketRow, type OutsideRow } from '../../src/engine/outside';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { partStateReading, readings, seenReadings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { roll } from '../../src/engine/roll';
import { makeRules } from '../../src/engine/rules';
import { restore, Run } from '../../src/engine/run';
import { SYSTEMS } from '../../src/engine/systems';
import { deckOf } from '../../src/engine/systems/deck';
import { milestonesOf } from '../../src/engine/systems/milestones';
import { MILESTONES } from '../../src/engine/milestones';
import { marketOf } from '../../src/engine/systems/models';
import { fresh, measure, modelsOf, swapTarget, tableFor, VERSION, watched } from '../../src/engine/versions';
import { refusal } from '../../src/engine/input';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const place = (kind: string, x = 0): Command => ({ type: 'place', kind, x, y: 0 });

const row = (kind: string, market: MarketRow): OutsideRow => ({ kind, perDay: 1, market });

/** The catalog with the deck and the market made for these rows only, and a milestone at the first model event. */
function rulesOf(...rows: OutsideRow[]) {
  return makeRules({
    parts: PARTS,
    systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf(rows) : s.name === 'models' ? marketOf(rows) : s.name === 'milestones' ? milestonesOf([...MILESTONES, { name: 'a model event', count: 'model events', level: 1 }]) : s)),
    acts: ACTS,
  });
}

const BOARD: Command[] = [place('worker cheap'), place('worker mid', 240), place('worker top', 480)];

/** An open run with a worker of every tier placed (parts 1, 2 and 3), stepped until `until` is true of the log, with the deck then switched off. */
function runUntil(rules: ReturnType<typeof rulesOf>, until: (run: Run) => boolean, seed = 1): Run {
  const run = openRun(new Run(rules, seed));
  for (const c of BOARD) expect(run.submit(c)).toBe(true);
  while (!until(run) && run.world.t < 30 * DAY) run.step();
  expect(until(run)).toBe(true);
  expect(run.submit({ type: 'deck', dealt: false })).toBe(true);
  return run;
}

const newModel = row('new model', marketRow({ op: 'new', reach: 0.1, price: 0.5 }));
const worseModel = row('new model', marketRow({ op: 'new', reach: 0, price: 0.5, worse: 1, by: 0.4 }));
const sunrise = row('deprecation', marketRow({ op: 'notice', days: 2 }));
const drift = row('silent update', marketRow({ op: 'drift', by: 0.2 }));

const stationOf = (run: Run, tier: string) => [...run.world.stations.values()].find(s => s.row.model?.tier === tier)!;
const set = (run: Run, id: number, value: number) => run.submit({ type: 'set', id, setting: VERSION.name, value });
const partOf = (run: Run, tier: string) => [...run.world.stations].find(([, s]) => s.row.model?.tier === tier)![0];

describe('a run on a version', () => {
  const model = RULES.parts.get('worker mid')!.model!;
  const at = (shift?: Partial<Record<'correctness' | 'fit' | 'operability' | 'maintainability', number>>) =>
    roll(1, model, { item: 4, attempt: 1, difficulty: 0.2, effort: 1, clarity: 1, shift: { correctness: 0, fit: 0, operability: 0, maintainability: 0, ...shift } });

  test('a shift moves the mean of its field and no other, on the same dice', () => {
    const base = at();
    const worse = at({ operability: -0.3 });
    expect(worse.operability).toBeLessThan(base.operability);
    expect(worse.correctness).toBe(base.correctness);
    expect(worse.fit).toBe(base.fit);
    expect(roll(1, model, { item: 4, attempt: 1, difficulty: 0.2, effort: 1, clarity: 1 })).toEqual(base);
  });

  test('the eval set is fixed: the same version measures the same, a worse one measures lower, and a longer reach measures higher', () => {
    const v1 = fresh(model);
    expect(measure(model, v1)).toBe(measure(model, fresh(model)));
    expect(measure(model, { ...fresh(model), measured: null, shift: { ...v1.shift, fit: -0.4 } })).toBeLessThan(measure(model, v1));
    expect(measure(model, { ...fresh(model), measured: null, reach: 0.9 })).toBeGreaterThan(measure(model, v1));
  });
});

describe('a new model', () => {
  const run = runUntil(rulesOf(newModel), r => events(r, 'version', 'new').length > 0);
  const landed = events(run, 'version', 'new')[0]!.data;
  const tier = landed.tier as string;

  test('opens no incident, is a model event and is announced', () => {
    expect(events(run, 'incident')).toHaveLength(0);
    expect(events(run, 'outside')).toHaveLength(0);
    expect(events(run, 'milestone').map(e => e.data.name)).toContain('a model event');
    expect(String(read(run)['model events'])).toStartWith('1 (day ');
    expect(read(run)['outside events']).toBe('0');
  });

  test('is a version of one tier that reaches further and bills less, and a worker swaps to it', () => {
    const [first, second] = tableFor(run.world, stationOf(run, tier).row.model!);
    expect(second!.n).toBe(2);
    expect(second!.reach).toBeGreaterThan(first!.reach);
    expect(second!.price).toBe(0.5);
    const id = partOf(run, tier);
    expect(refusal(run.world, { type: 'set', id, setting: VERSION.name, value: 3 })).toBe(REASONS.versionNotOut);
    expect(set(run, id, 2)).toBe(true);
    expect(stationOf(run, tier).settings.version).toBe(2);
    expect(events(run, 'edit').filter(e => e.data.setting === VERSION.name)).toHaveLength(1);
  });

  test('the other tiers stay as they were, and a part placed now starts on version 1', () => {
    for (const other of ['cheap', 'mid', 'top'].filter(t => t !== tier)) expect(tableFor(run.world, stationOf(run, other).row.model!)).toHaveLength(1);
    expect(run.submit(place('worker mid', 960))).toBe(true);
    const placed = [...run.world.stations.values()].at(-1)!;
    expect(placed.settings.version).toBe(1);
  });

  test('replays from its save', () => {
    const saved = run.save();
    expect(restore(rulesOf(newModel), saved)?.digest).toBe(run.digest);
  });
});

describe('a deprecation', () => {
  const run = runUntil(rulesOf(newModel, sunrise), r => events(r, 'version', 'notice').length > 0);
  const notice = events(run, 'version', 'notice')[0]!.data;
  const tier = notice.tier as string;
  const id = partOf(run, tier);

  test('stops the version on the day it names, and the worker on it with it, until it is swapped', () => {
    expect(notice.version).toBe(1);
    expect(stationOf(run, tier).settings.version).toBe(1);
    expect(partStateReading(run.world, id)!.state).not.toBe('held');
    while (run.world.t < (notice.stop as number) + 1) run.step();
    expect(events(run, 'version', 'retired').some(e => e.data.tier === tier && e.data.version === 1)).toBe(true);
    expect(partStateReading(run.world, id)!.state).toBe('held');
    expect(refusal(run.world, { type: 'act', act: 'prompt', args: { part: id } })).not.toBeNull();
  });

  test('cannot be swapped back to, and a worker moved off it runs again', () => {
    expect(set(run, id, 1)).toBe(false);
    expect(refusal(run.world, { type: 'set', id, setting: VERSION.name, value: 1 })).toBe(REASONS.settingAlreadySo);
    expect(set(run, id, 2)).toBe(true);
    expect(partStateReading(run.world, id)!.state).not.toBe('held');
    expect(refusal(run.world, { type: 'set', id: partOf(run, tier), setting: VERSION.name, value: 1 })).toBe(REASONS.versionRetired);
  });

  test('a part placed after it starts on the newest version that is still in use', () => {
    expect(run.submit(place(`worker ${tier}`, 1200))).toBe(true);
    expect([...run.world.stations.values()].at(-1)!.settings.version).toBe(2);
  });

  test('lands only on a tier that has a newer version to move to', () => {
    const lone = openRun(new Run(rulesOf(sunrise), 1));
    for (let i = 0; i < 5 * DAY; i++) lone.step();
    expect(events(lone, 'model').length).toBeGreaterThan(0);
    expect(events(lone, 'version')).toHaveLength(0);
    expect(read(lone)['model events']).toBe('0');
  });
});

describe('a silent update', () => {
  const run = runUntil(rulesOf(drift), r => events(r, 'version', 'drift').length > 0);
  const tier = events(run, 'version', 'drift')[0]!.data.tier as string;

  test('moves what a tier measures, is not announced and does not open the shelf', () => {
    const was = measure(stationOf(run, tier).row.model!, fresh(stationOf(run, tier).row.model!));
    const now = watched(run.world).find(w => w.model.tier === tier)!;
    expect(measure(now.model, now.inForce)).not.toBe(was);
    expect(events(run, 'milestone').map(e => e.data.name)).not.toContain('a model event');
    expect(events(run, 'incident')).toHaveLength(0);
    expect(String(read(run)['model events'])).toStartWith('1 (day ');
  });
});

describe('the eval suite', () => {
  const rules = rulesOf(newModel);
  const withSuite = runUntil(rules, r => events(r, 'version', 'new').length > 0);
  withSuite.submit(place('eval suite', 1200));
  for (let i = 0; i < 3 * DAY; i++) withSuite.step();
  const without = runUntil(rules, r => events(r, 'version', 'new').length > 0);
  for (let i = 0; i < 3 * DAY; i++) without.step();
  const keys = (run: Run) => seenReadings(run.world).map(r => r.key).filter(k => k.startsWith('measured quality'));

  test('bills tokens for each version it measures, each day, and nothing else changes', () => {
    expect(Number(read(withSuite)['eval tokens'])).toBeGreaterThan(0);
    expect(read(without)['eval tokens']).toBe(0);
    expect(events(withSuite, 'cost').some(e => e.data.source === 'evals')).toBe(true);
    expect(events(withSuite, 'run')).toHaveLength(events(without, 'run').length);
  });

  test('reports the models group only while it is placed, and the newest version beside the one in force', () => {
    expect(keys(without)).toEqual([]);
    expect(keys(withSuite)).toContain('measured quality, mid');
    expect(keys(withSuite)).toContain('measured quality, mid, newest');
    const tier = events(withSuite, 'version', 'new')[0]!.data.tier as string;
    const seen = Object.fromEntries(seenReadings(withSuite.world).map(r => [r.key, r.value]));
    expect(Number(seen[`measured quality, ${tier}, newest`])).toBeGreaterThan(Number(seen[`measured quality, ${tier}`]) - 0.05);
  });
});

describe('the swapper', () => {
  const swapper = BOTS.find(b => b.name === 'swapper')!;
  const play30 = (rows: OutsideRow[], suite: boolean) => {
    const run = openRun(new Run(rulesOf(...rows), 1));
    for (const c of BOARD) run.submit(c);
    const policy = swapper.start();
    let placed = false;
    while (run.world.t < 6 * DAY) {
      if (suite && !placed && events(run, 'version', 'new').length > 0) {
        placed = run.submit(place('eval suite', 1200));
      }
      for (const c of policy(run.world)) run.submit(c);
      run.step();
    }
    return run;
  };
  const swaps = (run: Run) => events(run, 'edit').filter(e => e.data.setting === VERSION.name);

  test('swaps blind to the newest version the minute it is out, even one that is worse', () => {
    const run = play30([worseModel], false);
    expect(swaps(run).length).toBeGreaterThan(0);
    const tier = events(run, 'version', 'new')[0]!.data.tier as string;
    expect(stationOf(run, tier).settings.version).toBeGreaterThan(1);
  });

  test('with an eval suite it swaps to a version that measures better and leaves a worse one alone', () => {
    const better = play30([newModel], true);
    expect(swaps(better).length).toBeGreaterThan(0);
    const worse = play30([worseModel], true);
    expect(events(worse, 'version', 'new').length).toBeGreaterThan(0);
    expect(swaps(worse)).toHaveLength(0);
    for (const station of worse.world.stations.values()) if (station.row.model) expect(swapTarget(worse.world, station, true)).toBeNull();
  });

  test('a worker on a version that has stopped always moves', () => {
    const run = runUntil(rulesOf(newModel, sunrise), r => events(r, 'version', 'notice').length > 0);
    const notice = events(run, 'version', 'notice')[0]!.data;
    while (run.world.t < (notice.stop as number) + 1) run.step();
    const station = stationOf(run, notice.tier as string);
    expect(swapTarget(run.world, station, true)).not.toBeNull();
    expect(swapTarget(run.world, station, false)).not.toBeNull();
  });
});

describe('incidents after a swap', () => {
  test('on a seed whose mid tier gets a worse model while `live` still has tickets, a factory with an eval suite has fewer', () => {
    const bot = BOTS.find(b => b.name === 'swapper')!;
    const after = (layout: string) => {
      const out = play(RULES, { layout: LAYOUTS.find(l => l.name === layout)!, bot, days: 360, seed: 34 });
      expect(out.replayMatches).toBe(true);
      return Number(out.lines.find(l => l.startsWith('incidents after a swap: '))!.split(': ')[1]);
    };
    expect(after('live')).toBeGreaterThan(0);
    expect(after('live-evals')).toBeLessThan(after('live'));
  });

  test('the deck lists the three market rows, and the models system keeps their numbers in the save revision', () => {
    expect(DECK.filter(r => r.market).map(r => r.kind)).toEqual(['deprecation', 'new model', 'silent update']);
    const revision = (rows: OutsideRow[]) => makeRules({ parts: [], systems: [marketOf(rows)], acts: [] }).revision;
    expect(revision([{ ...newModel, market: { ...newModel.market!, worse: 0.6 } }])).not.toBe(revision([newModel]));
    expect(modelsOf(openRun(new Run(RULES, 1)).world)?.tiers.size).toBe(0);
  });
});
