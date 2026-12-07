import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { describeDeploy, deploysAfter, DEPLOYS, visibleDeploys, type Deploy } from '../../src/app/deploys';
import { describeNews } from '../../src/app/incidents';
import { incidentReadings, newsReadings, offerReadings, productionReadings, readings, waitingReadings, type NewsReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const name = (part: number) => `part ${part}`;
const DAY = CLOCK.minutesPerDay;

const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

/** Takes the act exactly as the queue's button does: the first way the engine offers it now. */
function take(run: Run, act: string): boolean {
  const offer = offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === act);
  return offer !== undefined && run.submit({ type: 'act', act: offer.act, args: offer.args });
}

function until(run: Run, minutes: number, done: () => boolean): void {
  for (let i = 0; i < minutes && !done(); i++) run.step();
  expect(done()).toBe(true);
}

const live = (run: Run, known = true) => productionReadings(run.world, known).find(r => r.key === 'changes live')?.value;
const state = (run: Run, known = true) => productionReadings(run.world, known).find(r => r.key === 'production')?.value;

describe('work a drop takes is announced', () => {
  test('a change that reaches a drop is told once, with the part that took it, and the wire it came by stays', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'worker mid', x: 0, y: 0 },
      { type: 'place', kind: 'drop', x: 240, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    );
    expect(take(run, 'prompt')).toBe(true);
    until(run, DAY, () => newsReadings(run.world, 0).some(n => n.what === 'dropped'));
    const told = newsReadings(run.world, 0).filter(n => n.what === 'dropped');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ part: 2, item: 'change' });
    expect(describeNews(told[0]!, name)?.text).toBe(`Change ${told[0]!.thing} was taken off the board by part 2.`);
    for (let i = 0; i < 200; i++) run.step();
    expect(newsReadings(run.world, 0).filter(n => n.what === 'dropped')).toHaveLength(1);
  });
});

describe('the simple path from the empty board', () => {
  test('a worker, a deploy and a production part: one prompt, one deploy, and a feature is live', () => {
    const run = openRun(new Run(RULES, 1));
    expect(productionReadings(run.world, true)).toEqual([]);
    send(
      run,
      { type: 'deck', dealt: false },
      { type: 'place', kind: 'worker mid', x: 0, y: 0 },
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
      { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    );
    expect(live(run)).toBe(0);
    expect(newsReadings(run.world, 0)).toEqual([]);

    // Deploy has nothing to ship yet; Prompt is one click and writes its own ticket.
    expect(take(run, 'deploy')).toBe(false);
    expect(take(run, 'prompt')).toBe(true);
    until(run, DAY, () => take(run, 'deploy'));
    until(run, DAY, () => live(run) === 1);

    const news = newsReadings(run.world, 0).filter(n => n.what === 'live');
    expect(news).toHaveLength(1);
    expect(news[0]).toMatchObject({ changes: 1 });
    const list = deploysAfter([], news);
    expect(list).toHaveLength(1);
    expect(describeDeploy(list[0]!)).toMatchObject({ outcome: 'live', detail: 'Live' });
    expect(readings(run.world).find(r => r.key === 'deploys')?.value).toBe(1);
  });
});

/** The simple path with a fixture that makes `changes` merged changes with hidden defects, deployed once at minute 60; the deck is off. */
function build(seed: number, changes: number, parts: string[]): Run {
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
    { type: 'traffic', users: 0 },
  );
  for (const kind of parts) send(run, { type: 'place', kind, x: 0, y: 900 });
  return run;
}

/** The first seed whose release crashes going live; the run is returned one minute after the crash. */
function crashed(parts: string[] = []): Run {
  for (let seed = 1; seed <= 400; seed++) {
    const probe = build(seed, 10, parts);
    until(probe, 200, () => probe.world.production.opened > 0 || probe.world.t >= 199);
    if (probe.world.production.opened === 0) continue;
    return probe;
  }
  throw new Error('no seed crashed the release');
}

/** Minutes from the crash to the announcement that it was found, and what that announcement said. */
function found(run: Run): { after: number; news: NewsReading } {
  const opened = run.world.log.events.find(e => e.kind === 'incident' && e.data.op === 'opened')!;
  until(run, 3 * DAY, () => newsReadings(run.world, 0).some(n => n.what === 'found'));
  const news = newsReadings(run.world, 0).find(n => n.what === 'found')!;
  return { after: run.world.t - opened.t, news };
}

describe('a deploy that crashes', () => {
  test('is live and well as far as a player knows until the incident is found, then it is a failed deploy', () => {
    const run = crashed();
    // The truth is down from the crash; what a player may know is up, with no incident and no announcement of one.
    expect(state(run, false)).toBe('down');
    expect(state(run)).toBe('up');
    expect(incidentReadings(run.world, false)).toHaveLength(1);
    expect(incidentReadings(run.world, true)).toEqual([]);
    const before = newsReadings(run.world, 0);
    expect(before.filter(n => n.what === 'found')).toEqual([]);
    expect(before.map(n => describeNews(n, name)).filter(Boolean)).toEqual([]);
    const shown = deploysAfter([], before);
    expect(shown.map(d => describeDeploy(d).outcome)).toEqual(['live']);

    const { news } = found(run);
    expect(news).toMatchObject({ by: 'churn', changes: 10 });
    expect(news.release).toBe(before.find(n => n.what === 'live')!.release);
    expect(state(run)).toBe('down');
    expect(incidentReadings(run.world, true).map(i => i.stage)).toEqual(['diagnose']);
    const after = deploysAfter(shown, newsReadings(run.world, 0).slice(before.length));
    expect(describeDeploy(after[0]!)).toMatchObject({ outcome: 'failed', detail: `Failed, incident ${news.incident}` });
    expect(describeNews(news, name)?.text).toBe(`Release ${news.release} failed. Incident ${news.incident} found through churn.`);
  });

  test('is found at once with a monitor placed and only after the detect stage without one', () => {
    const without = found(crashed());
    const monitored = found(crashed(['monitoring']));
    expect(monitored.news.by).toBe('monitoring');
    expect(monitored.after).toBeLessThan(120);
    expect(without.after).toBeGreaterThanOrEqual(2880);
  });

  test('is told the same whole or in windows: a window that opens after the crash still names the release', () => {
    const run = crashed(['monitoring']);
    const { news } = found(run);
    const whole = newsReadings(run.world, 0);
    const at = whole.find(n => n.what === 'found')!;
    const since = at.day * DAY + at.minute;
    const window = newsReadings(run.world, since).find(n => n.what === 'found');
    expect(window).toEqual(news);
    expect(window!.release).toBeGreaterThan(0);
  });

  test('an incident an outside event opened is known the minute it lands', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'production', x: 0, y: 0 },
      { type: 'traffic', users: 1000 },
    );
    until(run, 90 * DAY, () => [...run.world.production.incidents.values()].some(i => i.outside !== null));
    const seen = incidentReadings(run.world, true);
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ stage: 'detect' });
    expect(seen[0]!.event).not.toBe('');
  });
});

describe('the list of deploys', () => {
  const news = (over: Partial<NewsReading>): NewsReading => ({ what: 'live', incident: 0, event: '', tier: '', version: 0, stop: 0, release: 1, changes: 1, by: '', minutes: 0, milestone: '', parts: [], part: 0, item: '', thing: 0, day: 3, minute: 605, ...over });

  test('the newest release leads and only the last few are on screen', () => {
    let list: readonly Deploy[] = [];
    for (let release = 1; release <= DEPLOYS.lines + 2; release++) list = deploysAfter(list, [news({ release })]);
    expect(visibleDeploys(list).map(d => d.release)).toEqual([5, 4, 3]);
  });

  test('a failed release stays on screen while its incident is open, however many went live since, and goes when it closes', () => {
    let list: readonly Deploy[] = [];
    for (let release = 1; release <= 10; release++) list = deploysAfter(list, [news({ release })]);
    // Found a long way after the crash: release 2 is far down the list by now.
    list = deploysAfter(list, [news({ what: 'found', release: 2, changes: 1, incident: 5, by: 'churn' })]);
    expect(visibleDeploys(list).map(d => d.release)).toEqual([10, 9, 8, 2]);
    expect(describeDeploy(visibleDeploys(list).at(-1)!).detail).toBe('Failed, incident 5');
    list = deploysAfter(list, [news({ what: 'closed', incident: 5, release: 0, changes: 0, by: 'hand', minutes: 900 })]);
    expect(visibleDeploys(list).map(d => d.release)).toEqual([10, 9, 8]);
    // Releases are remembered for a long while, so a failure found late can still be marked, and not for ever.
    for (let release = 11; release <= DEPLOYS.keep + 20; release++) list = deploysAfter(list, [news({ release })]);
    expect(list).toHaveLength(DEPLOYS.keep);
  });

  test('a failure found marks its release and a close marks the incident; other news changes nothing', () => {
    let list = deploysAfter([], [news({ release: 1 }), news({ release: 2, changes: 4 })]);
    expect(list.map(d => describeDeploy(d).detail)).toEqual(['Live', 'Live']);
    list = deploysAfter(list, [news({ what: 'found', release: 2, changes: 4, incident: 9, by: 'monitoring' }), news({ what: 'landed', incident: 10, event: 'cost spike', release: 0 })]);
    expect(list.map(d => describeDeploy(d).outcome)).toEqual(['failed', 'live']);
    expect(describeDeploy(list[0]!).detail).toBe('Failed, incident 9');
    list = deploysAfter(list, [news({ what: 'closed', incident: 9, by: 'hand', release: 0, changes: 0, minutes: 700 })]);
    expect(describeDeploy(list[0]!).detail).toBe('Failed, incident 9, closed');
    // A found incident of a release that left the list, or one no deploy crashed, marks nothing.
    expect(deploysAfter(list, [news({ what: 'found', release: 77, incident: 11 }), news({ what: 'found', release: 0, incident: 12 })])).toEqual(list);
  });

  test('a deploy is written with its size and when it went live', () => {
    const [newest, older] = deploysAfter([], [news({ release: 10, changes: 10, day: 12, minute: 65 }), news({ release: 11, changes: 1 })]);
    expect(describeDeploy(older!)).toEqual({ title: 'Release 10, 10 changes', outcome: 'live', detail: 'Live', when: 'Day 12 01:05' });
    expect(describeDeploy(newest!).title).toBe('Release 11, 1 change');
  });
});
