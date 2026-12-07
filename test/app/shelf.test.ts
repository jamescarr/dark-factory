import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { unlocked } from '../../src/engine/milestone';
import { newsReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { describeNews } from '../../src/app/incidents';
import { described, lockedLine, matches, rentCell, rentLine, standing, unlockClause } from '../../src/app/shelf';
import { reveals } from '../../src/app/sensors';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const rows = [...RULES.parts.values()].filter(row => !row.scripted);
const REWARDS = ['chaos', 'error budget', 'support desk'];

/** The kinds the shelf lets the player pick up now. */
const offered = (run: Run) => rows.filter(row => unlocked(run.world, row.kind)).map(row => row.kind);

/** The run played by `ships-fit` until the company has a hundred subscribers. */
function grown(run: Run): Run {
  const policy = BOTS.find(b => b.name === 'ships-fit')!.start();
  while (run.world.t < 120 * DAY && !run.world.unlocks.reached.includes('hundred subscribers')) {
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }
  expect(run.world.unlocks.reached).toContain('hundred subscribers');
  return run;
}

describe('what the shelf offers as the company grows', () => {
  test('a new run offers every part but the three rewards for scale', () => {
    const run = new Run(RULES, 1);
    expect(offered(run)).toEqual(rows.map(row => row.kind).filter(kind => !REWARDS.includes(kind)));
    expect(newsReadings(run.world, 0)).toEqual([]);
  });

  test('a hundred subscribers put the rewards on the shelf with no new run, and the ticker says so once', () => {
    const run = grown(new Run(RULES, 1));
    expect(offered(run)).toHaveLength(rows.length);
    const told = newsReadings(run.world, 0).filter(n => n.what === 'unlocked');
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ milestone: 'hundred subscribers', parts: REWARDS });
    expect(describeNews(told[0]!, part => `part ${part}`)?.text).toBe('Hundred subscribers reached. On the shelf: chaos, error budget, support desk.');
    // Read from the minute it was told it is told again; from the minute after, it is not.
    const at = run.world.log.events.find(e => e.kind === 'milestone' && e.data.name === 'hundred subscribers')!.t;
    expect(newsReadings(run.world, at).filter(n => n.what === 'unlocked')).toHaveLength(1);
    expect(newsReadings(run.world, at + 1).filter(n => n.what === 'unlocked')).toEqual([]);
  });

  test('an open run has every part and tells of no unlock', () => {
    const run = openRun(new Run(RULES, 1));
    expect(offered(run)).toHaveLength(rows.length);
    grown(run);
    expect(newsReadings(run.world, 0).filter(n => n.what === 'unlocked')).toEqual([]);
  });
});

describe('where a part stands on the shelf', () => {
  test('locked until its milestone, new until first picked up, and never new on an open run or for a starting part', () => {
    expect(standing({ unlock: 'hundred subscribers' }, false, false, false)).toBe('locked');
    expect(standing({ unlock: 'hundred subscribers' }, true, false, false)).toBe('new');
    expect(standing({ unlock: 'hundred subscribers' }, true, false, true)).toBe('ready');
    expect(standing({ unlock: 'hundred subscribers' }, true, true, false)).toBe('ready');
    expect(standing({ unlock: '' }, true, false, false)).toBe('ready');
  });

  test('a locked part says what unlocks it, for every milestone a row names', () => {
    expect(lockedLine('hundred subscribers')).toBe('After 100 subscribers.');
    expect(unlockClause('first incident')).toBe('after the first incident');
    expect(unlockClause('hundred subscribers')).toBe('after 100 subscribers');
    for (const row of rows) if (row.unlock !== '') expect(lockedLine(row.unlock)).toMatch(/^After .+\.$/);
  });

  test('rent is in dollars a month, or none', () => {
    expect(rentLine(60)).toBe('$60 a month');
    expect(rentLine(0)).toBe('no rent');
  });

  test('the rent column shows dollars alone, or locked', () => {
    expect(rentCell(60, 'ready')).toBe('$60');
    expect(rentCell(0, 'ready')).toBe('$0');
    expect(rentCell(1200, 'new')).toBe('$1,200');
    expect(rentCell(60, 'locked')).toBe('locked');
  });

  test('an entry is described by what the part says, what a sensor reveals, and its rent with its unit or what unlocks it', () => {
    const sensor = rows.find(row => row.reports.length > 0 && row.rent > 0)!;
    expect(described(sensor, false)).toBe(`${sensor.says} ${reveals(sensor)} $${sensor.rent} a month.`);
    const free = rows.find(row => row.reports.length === 0 && row.rent === 0)!;
    expect(described(free, false)).toBe(`${free.says} No rent.`);
    const reward = RULES.parts.get('support desk')!;
    expect(described(reward, true)).toBe(`${reward.says} After 100 subscribers.`);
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
