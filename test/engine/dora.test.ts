import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { GameEvent } from '../../src/engine/log';
import type { Layout } from '../../src/engine/layout';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { doraOf } from '../../src/engine/systems/dora';

const DORA_KEYS = ['change lead time', 'deploy frequency', 'change failure rate', 'time to restore'];
const DAY = CLOCK.minutesPerDay;
const onCall = BOTS.find(b => b.name === 'on-call')!;
const idle = BOTS.find(b => b.name === 'idle')!;
const nightly = LAYOUTS.find(l => l.name === 'deploy-nightly')!;
const every2 = LAYOUTS.find(l => l.name === 'deploy-every-2-days')!;

const ev = (t: number, kind: string, data: Record<string, number | string>): GameEvent => ({ t, kind, data });

/** Plays a layout with a bot step by step, as `play` does, and returns the run. */
function playRun(layout: Layout, bot: typeof onCall, days: number, seed: number, users?: number): Run {
  const run = new Run(RULES, seed);
  for (const command of layout.inputs) expect(run.submit(command)).toBe(true);
  if (users !== undefined) expect(run.submit({ type: 'traffic', users })).toBe(true);
  const policy = bot.start();
  while (run.world.t < days * DAY && run.world.ended === null) {
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }
  return run;
}

const doraOfRun = (run: Run) => readings(run.world).filter(r => DORA_KEYS.includes(r.key));

describe('DORA from the log alone', () => {
  test('a synthetic log gives exact lead time, frequency, failure rate and restore time', () => {
    const log: GameEvent[] = [
      ev(0, 'ticket written', { id: 10 }),
      ev(100, 'item', { op: 'made', id: 11 }),
      ev(200, 'item', { op: 'made', id: 12 }),
      ev(200, 'item', { op: 'made', id: 13 }),
      ev(300, 'item', { op: 'discarded', id: 12 }),
      ev(50, 'item', { op: 'released', id: 10, release: 100 }),
      ev(150, 'item', { op: 'released', id: 11, release: 100 }),
      ev(250, 'item', { op: 'released', id: 13, release: 101 }),
      ev(500, 'deploy', { op: 'live', id: 101 }),
      ev(600, 'deploy', { op: 'live', id: 100 }),
      ev(700, 'incident', { op: 'opened', id: 1, release: 100 }),
      ev(700, 'incident', { op: 'opened', id: 2, release: 100 }),
      ev(800, 'incident', { op: 'opened', id: 3, release: 100 }),
      ev(900, 'incident', { op: 'stage', id: 3, stage: 'diagnose' }),
      ev(1300, 'incident', { op: 'stage', id: 1, stage: 'mitigate' }),
      ev(1500, 'incident', { op: 'stage', id: 2, stage: 'mitigate' }),
    ];
    expect(doraOf(log, 2 * DAY)).toEqual([
      { key: 'change lead time', value: 466.7 },
      { key: 'deploy frequency', value: 1 },
      { key: 'change failure rate', value: '50%' },
      { key: 'time to restore', value: 700 },
    ]);
  });

  test('an empty log has no numbers to give', () => {
    expect(doraOf([], 0)).toEqual([
      { key: 'change lead time', value: 'none' },
      { key: 'deploy frequency', value: 0 },
      { key: 'change failure rate', value: 'none' },
      { key: 'time to restore', value: 'none' },
    ]);
  });

  test('time to restore is the minutes from opening to the mitigate stage, and only once it is mitigated', () => {
    const run = playRun(nightly, onCall, 30, 1, 1e9);
    const { events } = run.world.log;
    const opened = events.find(e => e.kind === 'incident' && e.data.op === 'opened');
    expect(opened).toBeDefined();
    const mitigated = events.filter(e => e.kind === 'incident' && e.data.op === 'stage' && e.data.stage === 'mitigate');
    const value = Object.fromEntries(doraOfRun(run).map(r => [r.key, r.value]))['time to restore'];
    if (mitigated.length === 0) {
      expect(value).toBe('none');
      return;
    }
    const minutes = mitigated.map(m => {
      const first = events.find(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.id === m.data.id)!;
      return m.t - first.t;
    });
    expect(value).toBe(Math.round((10 * minutes.reduce((a, b) => a + b, 0)) / minutes.length) / 10);
  });

  test('the readings of a live run equal the same numbers folded from its whole log', () => {
    const run = playRun(nightly, onCall, 30, 1, 1000);
    expect(doraOfRun(run)).toEqual(doraOf(run.world.log.events, run.world.t));
  });

  test('halving deploy frequency on the same seed raises time to restore', () => {
    for (const seed of [1, 3, 5]) {
      const lines = (layout: Layout, bot: typeof onCall) => play(RULES, { layout, bot, days: 90, seed }).lines;
      const value = (lines: string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
      const slow = lines(every2, onCall);
      const fast = lines(nightly, onCall);
      expect(value(slow, 'time to restore')).toBeGreaterThan(value(fast, 'time to restore'));
      expect(value(slow, 'deploy frequency')).toBeLessThan(value(fast, 'deploy frequency'));
      expect(slow).toContain('replay: match');
    }
  }, 60000);

  test('with no one responding, time to restore is none', () => {
    const { lines } = play(RULES, { layout: nightly, bot: idle, days: 90, seed: 1 });
    expect(lines).toContain('time to restore: none');
  });
});
