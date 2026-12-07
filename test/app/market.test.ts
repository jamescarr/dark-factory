import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { competitorShips } from '../../src/engine/deck/competitor-ships';
import { deprecation } from '../../src/engine/deck/deprecation';
import { newModel } from '../../src/engine/deck/new-model';
import { silentUpdate } from '../../src/engine/deck/silent-update';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { PARTS } from '../../src/engine/parts';
import { awarenessTrend, controlReading, launchReading, LAUNCH_ACT, newsReadings, partStateReading, readings, seenReadings, trendOf, TREND, type LaunchReading, type Reading, type TrendReading } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { SYSTEMS } from '../../src/engine/systems';
import { SENSORS } from '../../src/engine/systems/sensors';
import { awareOn } from '../../src/engine/systems/market';
import { competitorsOf } from '../../src/engine/systems/competitors';
import { deckOf } from '../../src/engine/systems/deck';
import { marketOf } from '../../src/engine/systems/models';
import { VERSION } from '../../src/engine/versions';
import { COMPETITOR_WORDS, describeOutside, keepOutside } from '../../src/app/news';
import { tileLine, inspectorLines } from '../../src/app/control';
import { describeAwareness, describeLaunch, describeNew, describeSegment, foundSegments, noSegments, underWay } from '../../src/app/market';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

function play(inputs: readonly Command[]): Run {
  const run = new Run(RULES, 1);
  for (const command of inputs) expect(run.submit(command)).toBe(true);
  return run;
}

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!.inputs;

function days(run: Run, n: number): void {
  for (let i = 0; i < n * DAY; i++) run.step();
}

const aware = (run: Run) => Number(readings(run.world).find(r => r.key === 'aware')!.value);

/** `ship-enterprise` with an `analytics` placed and a marketing budget of `budget` dollars a month. */
function market(budget: number, sensor = true): Run {
  const run = play(layout('ship-enterprise'));
  if (sensor) expect(run.submit({ type: 'place', kind: 'analytics', x: 720, y: 320 })).toBe(true);
  if (budget > 0) expect(run.submit({ type: 'marketing', value: budget })).toBe(true);
  return run;
}

const launch = (over: Partial<LaunchReading> = {}): LaunchReading => ({ fresh: 2, launches: 0, features: 2, until: null, minutes: 120, refusal: null, ...over });

describe('the words of the Market tab', () => {
  test('a segment is found once it has people in it, and one with none is not told', () => {
    const seen: Reading[] = [{ key: 'subscribers by segment', value: 'enterprise 0, hobbyists 12, teams 1' }];
    expect(foundSegments(seen)).toEqual([{ name: 'hobbyists', subscribers: 12 }, { name: 'teams', subscribers: 1 }]);
    expect(foundSegments(seen).map(describeSegment)).toEqual(['Hobbyists: 12 subscribers', 'Teams: 1 subscriber']);
    expect(foundSegments([])).toEqual([]);
  });

  test('with no reading of the segments the list says no sensor reports the market, and with one it says none has people', () => {
    expect(noSegments([])).toBe('No sensor reports the market.');
    expect(noSegments([{ key: 'subscribers by segment', value: 'enterprise 0, hobbyists 0, teams 0' }])).toBe('No segment has people in it yet.');
  });

  test('awareness is a number with its direction over the span it names and its age, and nothing without a number', () => {
    const seen: Reading[] = [{ key: 'aware', value: 1200, age: 180, noise: 0.1 }];
    const rising: TrendReading = { way: 'rising', days: 7, day: 20 };
    expect(describeAwareness(seen, rising)).toEqual({ line: '1,200 aware, rising over 7 days', age: 'as of 3 h ago' });
    expect(describeAwareness(seen, { ...rising, way: 'falling', days: 30 }).line).toBe('1,200 aware, falling over 30 days');
    expect(describeAwareness(seen, null).line).toBe('1,200 aware');
    expect(describeAwareness([], rising)).toEqual({ line: '', age: '' });
  });

  test('the launch says how much is new since the last launch', () => {
    expect(describeNew(launch({ features: 0, fresh: 0 }))).toBe('Nothing has shipped yet.');
    expect(describeNew(launch())).toBe('2 features shipped, none launched.');
    expect(describeNew(launch({ fresh: 1, launches: 1 }))).toBe('1 feature new since the last launch.');
    expect(describeNew(launch({ fresh: 0, launches: 1 }))).toBe('Nothing new since the last launch.');
    expect(describeLaunch(launch({ fresh: 1, launches: 1 }))).toBe('Launch: 1 feature new since the last launch, 120 min');
    expect(underWay(launch({ until: 24 }))).toBe('A launch is under way until day 24.');
    expect(underWay(launch())).toBe('');
  });
});

describe('what the tab shows on a run', () => {
  test('without a sensor on the market nothing is read from it, and the budget and the launch still work', () => {
    const run = market(100, false);
    days(run, 20);
    const seen = seenReadings(run.world);
    expect(foundSegments(seen)).toEqual([]);
    expect(describeAwareness(seen, awarenessTrend(run.world)).line).toBe('');
    expect(awarenessTrend(run.world)).toBeNull();
    expect(launchReading(run.world).refusal).toBeNull();
    expect(run.submit({ type: 'act', act: LAUNCH_ACT, args: {} })).toBe(true);
  });

  test('segments are found as people sign up, and only with a sensor on the market', () => {
    const run = market(100);
    expect(foundSegments(seenReadings(run.world))).toEqual([]);
    days(run, 60);
    const found = foundSegments(seenReadings(run.world));
    expect(found.length).toBeGreaterThan(0);
    for (const segment of found) expect(segment.subscribers).toBeGreaterThan(0);
  });

  test('a raised budget lifts awareness, a launch lifts it more and awareness then falls back', () => {
    const idle = market(0);
    const spent = market(100);
    days(idle, 20);
    days(spent, 20);
    expect(aware(spent)).toBeGreaterThan(aware(idle));

    const before = aware(spent);
    const quiet = launchReading(spent.world);
    expect(quiet.fresh).toBe(quiet.features);
    expect(quiet.launches).toBe(0);
    expect(describeNew(quiet)).toBe(`${quiet.fresh} features shipped, none launched.`);
    expect(spent.submit({ type: 'act', act: LAUNCH_ACT, args: {} })).toBe(true);
    days(spent, 2);
    const peak = aware(spent);
    expect(peak).toBeGreaterThan(before);
    const lifted = awarenessTrend(spent.world);
    expect(lifted?.way).toBe('rising');
    expect(describeAwareness(seenReadings(spent.world), lifted).line).toEndWith(`, rising over ${TREND.days} days`);

    days(spent, 14);
    expect(awarenessTrend(spent.world)?.way).toBe('falling');
    days(spent, 14);
    expect(aware(spent)).toBeLessThan(peak);
  });

  test('a launch spends what was new: the count is back to nothing, a second is refused while one is under way and nothing is new after it', () => {
    const run = market(100);
    days(run, 20);
    expect(run.submit({ type: 'act', act: LAUNCH_ACT, args: {} })).toBe(true);
    days(run, 1);
    const after = launchReading(run.world);
    expect(after.fresh).toBe(0);
    expect(after.launches).toBe(1);
    expect(after.until).not.toBeNull();
    expect(after.refusal).toBe('a launch is already under way');
    days(run, 5);
    expect(launchReading(run.world)).toMatchObject({ until: null, refusal: null });
    expect(describeNew(launchReading(run.world))).toBe('Nothing new since the last launch.');
  });

  test('a launch with nothing in the product is refused with its reason', () => {
    const run = openRun(new Run(RULES, 1));
    expect(launchReading(run.world).refusal).toBe('no feature is in the product');
    expect(describeNew(launchReading(run.world))).toBe('Nothing has shipped yet.');
  });

  test('there is no direction until a sensor has reported the market for a week', () => {
    const run = market(100, false);
    days(run, 10);
    expect(run.submit({ type: 'place', kind: 'analytics', x: 720, y: 320 })).toBe(true);
    days(run, TREND.days - 1);
    expect(awarenessTrend(run.world)).toBeNull();
    days(run, 2);
    expect(awarenessTrend(run.world)).not.toBeNull();
  });

  test('the direction agrees with awareness over the span it names, day by day through a launch and its fall', () => {
    const run = market(100);
    // Past the sensor's lag into each day, so the newest sample it shows is of that day.
    for (let i = 0; i < 6 * 60; i++) run.step();
    days(run, 10);
    expect(run.submit({ type: 'act', act: LAUNCH_ACT, args: {} })).toBe(true);
    const seen = new Set<string>();
    for (let n = 0; n < 40; n++) {
      days(run, 1);
      const trend = awarenessTrend(run.world)!;
      expect(trend.day).toBe(Math.floor(run.world.t / DAY));
      const now = awareOn(run.world, trend.day);
      const before = awareOn(run.world, trend.day - trend.days);
      if (trend.way === 'rising') expect(now).toBeGreaterThan(before);
      if (trend.way === 'falling') expect(now).toBeLessThan(before);
      seen.add(trend.way);
    }
    expect(seen).toContain('rising');
    expect(seen).toContain('falling');
  });

  test('a direction is a move past a share of the count and past what a rough sensor cannot tell, and at least one person', () => {
    expect<number>(TREND.perDay).toBe(CLOCK.minutesPerDay / SENSORS.step);
    expect(trendOf(1030, 1000, 0.1)).toBe('rising');
    expect(trendOf(1030, 1000, 0.9)).toBe('steady');
    expect(trendOf(940, 1000, 0.9)).toBe('falling');
    expect(trendOf(1000, 1000)).toBe('steady');
    expect(trendOf(1000 * (1 + TREND.share) + 1, 1000)).toBe('rising');
    expect(trendOf(1000 * (1 - TREND.share) - 1, 1000)).toBe('falling');
    expect(trendOf(1, 0)).toBe('steady');
    expect(trendOf(3, 0)).toBe('rising');
  });
});

/** The catalog with a deck that deals the given rows every day. */
function dealing(...rows: ReturnType<typeof dailyRow>[]) {
  return makeRules({
    parts: PARTS,
    systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf(rows) : s.name === 'models' ? marketOf(rows) : s.name === 'competitors' ? competitorsOf(rows) : s)),
    acts: ACTS,
  });
}
const dailyRow = (row: typeof newModel) => ({ ...row, perDay: 1 });

/** Runs made once, when the first test needs them, so a failure of the setup is a failed test. */
function once<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}

describe('model events and competitor moves on the news line', () => {
  const dealt = once(() => {
    const run = openRun(new Run(dealing(dailyRow(newModel), dailyRow(deprecation), dailyRow(silentUpdate), dailyRow(competitorShips)), 1));
    for (const kind of ['worker cheap', 'worker mid', 'worker top']) expect(run.submit({ type: 'place', kind, x: 0, y: 0 })).toBe(true);
    for (let i = 0; i < 6 * DAY; i++) run.step();
    expect(run.submit({ type: 'deck', dealt: false })).toBe(true);
    return { run, told: newsReadings(run.world, 0) };
  });

  test('a new version, a stop announced and a stop each say their tier and version, and a silent update says nothing', () => {
    const { run, told } = dealt();
    const notes = told.filter(n => n.what === 'model').map(n => describeOutside(n)!);
    expect(notes.length).toBeGreaterThan(0);
    const versions = run.world.log.events.filter(e => e.kind === 'version');
    expect(versions.some(e => e.data.op === 'drift')).toBe(true);
    expect(notes).toHaveLength(versions.filter(e => e.data.op !== 'drift').length);
    for (const note of notes) {
      expect(note.text).toMatch(/^Version \d+ of the [a-z ]+ model (is out|stops on day \d+|has stopped)\.$/);
      expect(note.incident).toBe(0);
    }
    expect(new Set(notes.map(n => n.key)).size).toBe(notes.length);
  });

  test('a competitor shipping is news with no incident, in its own words', () => {
    const { told } = dealt();
    const notes = told.filter(n => n.what === 'competitor').map(n => describeOutside(n)!);
    expect(notes.length).toBeGreaterThan(0);
    for (const note of notes) expect(note).toMatchObject({ text: COMPETITOR_WORDS, incident: 0 });
  });

  test('the news keeps them with the outside events, newest first', () => {
    const kept = keepOutside([], dealt().told);
    expect(kept.length).toBeGreaterThan(0);
    const days = kept.map(n => n.day);
    expect(days).toEqual([...days].sort((a, b) => b - a));
    expect(kept.some(n => n.text === COMPETITOR_WORDS)).toBe(true);
    expect(kept.some(n => n.text.startsWith('Version '))).toBe(true);
  });
});

describe('a worker on a version that stopped', () => {
  const stopped = once(() => {
    const rules = dealing(dailyRow(newModel), { ...dailyRow(deprecation), market: { ...deprecation.market!, days: 2 } });
    const run = openRun(new Run(rules, 1));
    for (const [at, kind] of ['worker cheap', 'worker mid', 'worker top'].entries()) expect(run.submit({ type: 'place', kind, x: at * 240, y: 0 })).toBe(true);
    const retired = () => run.world.log.events.find(e => e.kind === 'version' && e.data.op === 'retired');
    while (!retired() && run.world.t < 30 * DAY) run.step();
    expect(run.submit({ type: 'deck', dealt: false })).toBe(true);
    const event = retired()!;
    return { run, event, id: [...run.world.stations].find(([, s]) => s.row.model?.tier === event.data.tier)![0] };
  });

  test('reads held, and its tile and the inspector say which version stopped', () => {
    const { run, event, id } = stopped();
    const reading = controlReading(run.world, id)!;
    expect(reading.stopped).toBe(event.data.version as number);
    expect(partStateReading(run.world, id)!.state).toBe('held');
    expect(tileLine(reading, () => '')).toBe(`version ${reading.stopped} stopped`);
    expect(inspectorLines(reading, () => '')[0]).toBe(`Held: version ${reading.stopped} of its model has stopped. It runs again once it is swapped to a version that is out.`);
  });

  test('is told no longer once swapped to a version that is out', () => {
    const { run, id } = stopped();
    expect(run.submit({ type: 'set', id, setting: VERSION.name, value: 2 })).toBe(true);
    expect(controlReading(run.world, id)!.stopped).toBeNull();
    expect(tileLine(controlReading(run.world, id)!, () => '')).toBeNull();
  });
});
