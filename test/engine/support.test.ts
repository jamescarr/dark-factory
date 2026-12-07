import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { HAND } from '../../src/engine/hand';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { rolls } from '../../src/engine/part';
import { backlog } from '../../src/engine/request';
import { readings, whyReadings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';
import { supportOf, SUPPORT, isReal } from '../../src/engine/support';
import { REPUTATION } from '../../src/engine/systems/reputation';
import { emit } from '../../src/engine/world';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });

/** A run of a layout with traffic pinned at `users`, `days` long; `extra` is applied after the layout. */
function played(layout: string, users: number, days: number, extra: readonly Command[] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === layout)!.inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  for (const command of extra) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

const state = (run: Run) => supportOf(run.world)!;
const events = (run: Run, op: string) => run.world.log.events.filter(e => e.kind === 'support' && e.data.op === op);
const reading = (run: Run, key: string) => readings(run.world).find(r => r.key === key)!.value as number;

describe('the support desk row', () => {
  const desk = RULES.parts.get('support desk')!;

  test('it is a worker with a model that takes no input and files requests, and no other row answers', () => {
    expect([...RULES.parts.values()].filter(r => r.answers).map(r => r.kind)).toEqual(['support desk']);
    expect(desk).toMatchObject({ role: 'worker', unlock: 'hundred subscribers', account: 'tokens' });
    expect(desk.ports).toEqual([{ name: 'done', dir: 'out', carries: 'request' }]);
    expect(desk.model).not.toBeNull();
    // Its runs are not dice rolls that make a change, so no tier table or codebase tax counts it as a worker.
    expect(rolls(desk)).toBe(false);
  });
});

describe('support requests arrive', () => {
  test('with no users, and with users but no defect in production, none arrive', () => {
    expect(state(played('live', 0, 30)).arrived).toBe(0);
    const bare = played('empty', 5000, 30);
    expect(bare.world.production.latent.size).toBe(0);
    expect(state(bare).arrived).toBe(0);
  });

  test('more users write more of them, on the same seed', () => {
    const few = state(played('live', 1000, 60)).arrived;
    const many = state(played('live', 5000, 60)).arrived;
    expect(few).toBeGreaterThan(0);
    expect(many).toBeGreaterThan(few);
  });

  test('at 5,000 users they ask for more of the player\'s day than a day has', () => {
    const run = played('live', 5000, 60);
    const perDay = state(run).arrived / 60;
    // Fifteen minutes each is what the act `answer` takes; the hand works `workMinutesPerDay` a day.
    expect(perDay * 15).toBeGreaterThan(HAND.workMinutesPerDay);
    expect(reading(run, 'support waiting')).toBeGreaterThan(0);
  });

  test('requests that waited cost reputation for each request-day', () => {
    const run = openRun(new Run(RULES, 1));
    expect(reading(run, 'reputation')).toBe(1);
    run.step();
    emit(run.world, 'support', { op: 'waited', minutes: 100 * DAY });
    expect(reading(run, 'reputation')).toBeCloseTo(1 - 100 * REPUTATION.supportFallPerDay, 6);
  });

  test('requests that wait are announced as the minutes they waited, once a day', () => {
    const run = played('live', 5000, 5);
    const waited = events(run, 'waited');
    expect(waited.length).toBeGreaterThan(0);
    expect(waited.every(e => (e.data.minutes as number) > 0 && e.t % DAY === 0)).toBe(true);
  });
});

describe('the player answers', () => {
  test('the act answers the oldest, takes fifteen minutes, and files a real bug on the desk', () => {
    const run = played('live', 5000, 20);
    const oldest = state(run).queue[0]!;
    const ask = { id: oldest.first, real: isReal(1, oldest.first) };
    const before = state(run).queued;
    const bugs = backlog(run.world).length;
    expect(run.submit(act('answer'))).toBe(true);
    const start = run.world.t;
    while (run.world.hand.queue.length > 0 || run.world.hand.current !== null) run.step();
    expect(state(run).queued).toBeGreaterThanOrEqual(before - 1);
    const [done] = events(run, 'answered');
    expect(done!.data).toMatchObject({ id: ask.id, by: 'hand', wrong: false });
    expect(done!.t - start).toBeGreaterThanOrEqual(14);
    expect(done!.t - start).toBeLessThanOrEqual(16);
    // The player's own answer never misfiles: the request is a bug request on the desk exactly when it is a real one.
    const filed = backlog(run.world).slice(bugs).filter(r => r.source === 'support');
    expect(filed.length).toBe(ask.real ? 1 : 0);
    for (const r of filed) expect(r).toMatchObject({ kind: 'bug', bug: true, injected: false });
    expect(state(run).byYou).toBe(1);
  });

  test('with nothing waiting the act is refused and says why', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit(act('answer'))).toBe(false);
    expect(whyReadings(run.world).find(r => r.act === 'answer')).toEqual({ act: 'answer', possible: false, reason: REASONS.nothingToAnswer });
  });
});

describe('the support desk answers', () => {
  test('it answers with no act of the player, bills tokens and leaves fewer waiting than the player alone', () => {
    const alone = played('live', 5000, 60);
    const desk = played('live-supported', 5000, 60);
    expect(reading(desk, 'acts')).toBe(0);
    expect(reading(desk, 'support answered by desk')).toBeGreaterThan(0);
    expect(reading(desk, 'support tokens')).toBeGreaterThan(0);
    expect(reading(desk, 'support waiting')).toBeLessThan(reading(alone, 'support waiting'));
    expect(reading(alone, 'support answered by desk')).toBe(0);
  });

  test('the real bugs it files reach the backlog as bug requests from support, and some answers misfile', () => {
    const run = played('live-supported', 5000, 60);
    const answered = events(run, 'answered');
    const filed = answered.filter(e => (e.data.filed as number) > 0);
    expect(filed.length).toBeGreaterThan(0);
    const bugs = backlog(run.world).filter(r => r.source === 'support');
    expect(bugs.length).toBe(filed.length);
    expect(bugs.every(r => r.kind === 'bug')).toBe(true);
    // A misfile is a bug filed that is none, or a real one let go: some of the filed requests are no bug.
    const wrong = answered.filter(e => e.data.wrong === true);
    expect(wrong.length).toBeGreaterThan(0);
    expect(wrong.length).toBe(reading(run, 'support misfiled'));
    expect(bugs.filter(r => !r.bug).length).toBeGreaterThan(0);
    expect(bugs.filter(r => !r.bug).length).toBeLessThan(bugs.length);
  });

  test('a higher effort misfiles a smaller share, on the same seed', () => {
    const share = (effort: number) => {
      const run = played('live-supported', 5000, 60, [{ type: 'set', id: 7, setting: 'effort', value: effort }]);
      expect(run.world.stations.get(7)!.row.kind).toBe('support desk');
      return reading(run, 'support misfiled') / reading(run, 'support answered by desk');
    };
    expect(share(2)).toBeLessThan(share(0));
  });

  test('a desk taken off the board hands back what it was answering', () => {
    const run = played('live-supported', 5000, 10);
    while ([...state(run).working.values()].flat().length === 0 && run.world.t < 30 * DAY) run.step();
    expect([...state(run).working.values()].flat().length).toBeGreaterThan(0);
    const waiting = reading(run, 'support waiting');
    expect(run.submit({ type: 'remove', id: 7 })).toBe(true);
    run.step();
    expect(state(run).working.size).toBe(0);
    expect(reading(run, 'support waiting')).toBeGreaterThanOrEqual(waiting);
  });

  test('the share of requests that are real bugs follows the tuning', () => {
    const real = Array.from({ length: 2000 }, (_, id) => isReal(1, id + 1)).filter(Boolean).length / 2000;
    expect(Math.abs(real - SUPPORT.real)).toBeLessThan(0.05);
  });
});
