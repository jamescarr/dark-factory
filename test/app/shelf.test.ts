import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { unlocked } from '../../src/engine/milestone';
import { newsReadings, offerReadings, productionReadings, waitingReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { describeNews } from '../../src/app/incidents';
import { lockedLine, matches, rentLine, standing, unlockClause } from '../../src/app/shelf';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const rows = [...RULES.parts.values()].filter(row => !row.scripted);

const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

function take(run: Run, act: string): boolean {
  const offer = offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === act);
  return offer !== undefined && run.submit({ type: 'act', act: offer.act, args: offer.args });
}

/** The kinds the shelf lets the player pick up now. */
const offered = (run: Run) => rows.filter(row => unlocked(run.world, row.kind)).map(row => row.kind);

/** A run on the starting parts that ships its first release. */
function afterFirstDeploy(): Run {
  const run = new Run(RULES, 1);
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'place', kind: 'worker cheap', x: 0, y: 0 },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
  );
  expect(take(run, 'prompt')).toBe(true);
  for (let i = 0; i < 3 * DAY && productionReadings(run.world, true).find(r => r.key === 'changes live')?.value !== 1; i++) {
    take(run, 'deploy');
    run.step();
  }
  run.step();
  run.step();
  return run;
}

describe('what the shelf offers as the company grows', () => {
  test('a new run offers only the starting parts', () => {
    const run = new Run(RULES, 1);
    expect(offered(run).sort()).toEqual(['deploy', 'drop', 'production', 'worker cheap']);
    expect(newsReadings(run.world, 0)).toEqual([]);
  });

  test('the first deploy puts more on the shelf with no new run, and the ticker says so once', () => {
    const run = afterFirstDeploy();
    const now = offered(run);
    for (const kind of ['lint', 'merge', 'monitoring', 'unit tests']) expect(now).toContain(kind);
    expect(now).not.toContain('rollback');
    const told = newsReadings(run.world, 0).filter(n => n.what === 'unlocked');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ milestone: 'first deploy', parts: ['lint', 'merge', 'monitoring', 'unit tests'] });
    expect(describeNews(told[0]!, part => `part ${part}`)?.text).toBe('First deploy reached. On the shelf: lint, merge, monitoring, unit tests.');
    // Read from the minute it was told it is told again; from the minute after, it is not.
    const at = run.world.log.events.find(e => e.kind === 'milestone' && e.data.name === 'first deploy')!.t;
    expect(newsReadings(run.world, at).filter(n => n.what === 'unlocked')).toHaveLength(1);
    expect(newsReadings(run.world, at + 1).filter(n => n.what === 'unlocked')).toEqual([]);
  });

  test('an open run has every part and tells of no unlock', () => {
    const run = openRun(new Run(RULES, 1));
    expect(offered(run)).toHaveLength(rows.length);
    send(run, { type: 'place', kind: 'worker cheap', x: 0, y: 0 }, { type: 'place', kind: 'deploy', x: 240, y: 0 }, { type: 'place', kind: 'production', x: 480, y: 0 });
    send(run, { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' }, { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' });
    for (let i = 0; i < 3 * DAY; i++) {
      take(run, 'prompt');
      take(run, 'deploy');
      run.step();
    }
    expect(run.world.unlocks.reached).toContain('first deploy');
    expect(newsReadings(run.world, 0).filter(n => n.what === 'unlocked')).toEqual([]);
  });
});

describe('where a part stands on the shelf', () => {
  test('locked until its milestone, new until first picked up, and never new on an open run or for a starting part', () => {
    expect(standing({ unlock: 'first deploy' }, false, false, false)).toBe('locked');
    expect(standing({ unlock: 'first deploy' }, true, false, false)).toBe('new');
    expect(standing({ unlock: 'first deploy' }, true, false, true)).toBe('ready');
    expect(standing({ unlock: 'first deploy' }, true, true, false)).toBe('ready');
    expect(standing({ unlock: '' }, true, false, false)).toBe('ready');
  });

  test('a locked part says what unlocks it, for every milestone a row names', () => {
    expect(lockedLine('first deploy')).toBe('After the first deploy.');
    expect(unlockClause('first incident')).toBe('after the first incident');
    expect(unlockClause('ten merges')).toBe('after 10 merges');
    expect(unlockClause('hundred subscribers')).toBe('after 100 subscribers');
    for (const row of rows) if (row.unlock !== '') expect(lockedLine(row.unlock)).toMatch(/^After .+\.$/);
  });

  test('rent is in dollars a month, or none', () => {
    expect(rentLine(60)).toBe('$60 a month');
    expect(rentLine(0)).toBe('no rent');
  });
});

describe('the filter', () => {
  const keep = (query: string) => rows.filter(row => matches(row, query)).map(row => row.kind);

  test('an empty filter keeps every part', () => {
    expect(keep('')).toHaveLength(rows.length);
    expect(keep('   ')).toHaveLength(rows.length);
  });

  test('three letters narrow the shelf to parts whose kind or line has them, in any case', () => {
    const kept = keep('MON');
    expect(kept).toContain('monitoring');
    expect(kept.length).toBeLessThan(rows.length);
    for (const kind of kept) {
      const row = RULES.parts.get(kind)!;
      expect(`${row.kind} ${row.says}`.toLowerCase()).toContain('mon');
    }
    expect(keep('zzz')).toEqual([]);
  });

  test('every word typed must match', () => {
    expect(keep('unit tests')).toEqual(['unit tests']);
    expect(keep('unit zzz')).toEqual([]);
  });
});
