import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { unlocked } from '../../src/engine/milestone';
import { partRow, type PartRow } from '../../src/engine/part';
import { newsReadings, shelfReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { describeNews } from '../../src/app/incidents';
import { cardLines, entryName, gripOf, listed, lockedLine, matches, pickOf, rentCell, rentLine, standing, unlockClause } from '../../src/app/shelf';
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

  test('an entry is named by its kind and its rent with its unit, or new, or locked and what unlocks it, so the unit is heard on every entry', () => {
    expect(entryName({ kind: 'some part', rent: 60 }, 'ready', '')).toBe('Some part, $60 a month');
    expect(entryName({ kind: 'some part', rent: 0 }, 'ready', '')).toBe('Some part, no rent');
    expect(entryName({ kind: 'some part', rent: 1200 }, 'new', 'first incident')).toBe('Some part, new, $1,200 a month');
    expect(entryName({ kind: 'some part', rent: 60 }, 'locked', 'first incident')).toBe('Some part, locked, after the first incident');
  });

  test('on a new run each reward for scale is named locked and after 100 subscribers, and once reached by its rent', () => {
    const named = (run: Run) =>
      REWARDS.map(kind => {
        const row = RULES.parts.get(kind)!;
        return entryName(shelfReading(run.world, row), standing(row, unlocked(run.world, kind), run.world.unlocks.open, true), row.unlock);
      });
    const run = new Run(RULES, 1);
    expect(named(run)).toEqual(['Chaos, locked, after 100 subscribers', 'Error budget, locked, after 100 subscribers', 'Support desk, locked, after 100 subscribers']);
    for (const name of named(grown(run))) expect(name).toMatch(/^[A-Z][a-z ]+, (\$[\d,]+ a month|no rent)$/);
  });
});

describe('the card of a selected part', () => {
  const world = new Run(RULES, 1).world;
  const card = (row: PartRow, locked = false) => cardLines(row, shelfReading(world, row), locked);
  const part = (kind: string) => RULES.parts.get(kind)!;

  test('a sensor with no ports and no bill for users says what it does, what it shows, its role in one word, its rent with its unit and how many are placed', () => {
    const sensor = rows.find(row => row.reports.length > 0 && row.rent > 0 && row.perUser === 0 && row.ports.length === 0 && row.cost === 0)!;
    expect(card(sensor)).toEqual({
      role: 'Sensor',
      says: sensor.says,
      reveals: reveals(sensor),
      takes: '',
      gives: '',
      signalsIn: '',
      signalsOut: '',
      bills: '',
      rent: `$${sensor.rent} a month`,
      placed: 'On the board: 0.',
      unlock: '',
    });
    expect(card(sensor).reveals).toMatch(/^Shows .+\.$/);
  });

  test('a part that reports nothing shows no reveals line, and one with no rent says so', () => {
    const free = rows.find(row => row.reports.length === 0 && row.rent === 0 && row.perUser === 0)!;
    expect(card(free).reveals).toBe('');
    expect(card(free).rent).toBe('No rent');
  });

  test('a locked part shows what unlocks it, and the line goes once it may be placed', () => {
    const reward = part('support desk');
    expect(card(reward, true).unlock).toBe('After 100 subscribers.');
    expect(card(reward, false).unlock).toBe('');
  });

  test('every role is one word on a card', () => {
    for (const row of rows) expect(card(row).role).toMatch(/^[A-Z][a-z]+$/);
  });

  test('the cheap worker, deploy and production say between them that tickets become changes, changes become releases and production takes releases', () => {
    expect(card(part('worker cheap'))).toMatchObject({ takes: 'Takes tickets, requests and changes.', gives: 'Gives changes.', signalsIn: 'Signals in: hold, advice, tools.', signalsOut: '', bills: 'Bills tokens for each item.' });
    expect(card(part('deploy'))).toMatchObject({ takes: 'Takes changes.', gives: 'Gives releases.', signalsIn: 'Signals in: hold.', bills: 'Bills CI for each item.' });
    expect(card(part('production'))).toMatchObject({ takes: 'Takes releases.', gives: '', signalsIn: 'Signals in: scale.', bills: '' });
  });

  test('a sensor with a bill for users names its signal outputs and shows the bill in place of the rent line', () => {
    const sensor = rows.find(row => row.perUser > 0 && row.ports.some(port => port.dir === 'out' && port.carries === 'signal'))!;
    const lines = card(sensor);
    expect(lines.rent).toBe(`$${sensor.rent} a month + $${sensor.perUser} per 1,000 users`);
    expect(lines.signalsOut).toBe(`Signals out: ${sensor.ports.filter(port => port.carries === 'signal').map(port => port.name).join(', ')}.`);
    expect(lines.takes).toBe('');
  });

  test('the count on the board rises in the step its part is placed', () => {
    const run = new Run(RULES, 1);
    const row = part('deploy');
    expect(cardLines(row, shelfReading(run.world, row), false).placed).toBe('On the board: 0.');
    expect(run.submit({ type: 'place', kind: row.kind, x: 0, y: 0 })).toBe(true);
    expect(run.submit({ type: 'place', kind: row.kind, x: 240, y: 0 })).toBe(true);
    expect(cardLines(row, shelfReading(run.world, row), false).placed).toBe('On the board: 2.');
  });

  test('a row the catalog lacks gets its lines from the row alone', () => {
    const row = partRow({
      kind: 'some part',
      role: 'gate',
      ports: [
        { name: 'in', dir: 'in', carries: 'release', queue: 1 },
        { name: 'go', dir: 'in', carries: 'signal', queue: 1 },
        { name: 'done', dir: 'out', carries: 'release' },
        { name: 'failed', dir: 'out', carries: 'change' },
      ],
      cost: 2,
      account: 'cloud',
      rent: 70,
    });
    expect(card(row)).toMatchObject({ takes: 'Takes releases.', gives: 'Gives changes and releases.', signalsIn: 'Signals in: go.', signalsOut: '', bills: 'Bills cloud for each item.', rent: '$70 a month', placed: 'On the board: 0.' });
  });

  test('words are listed as a sentence lists them', () => {
    expect(listed([])).toBe('');
    expect(listed(['a'])).toBe('a');
    expect(listed(['a', 'b'])).toBe('a and b');
    expect(listed(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('what a press on an entry does besides selecting it', () => {
  test('a key holds the part, wherever the rails are', () => {
    expect(gripOf('key', false)).toBe('key');
    expect(gripOf('key', true)).toBe('key');
  });

  test('a mouse beside the board holds the part under the pointer', () => {
    expect(gripOf('mouse', false)).toBe('click');
  });

  test('a tap, or a click where the rails are drawers, only selects it', () => {
    expect(gripOf('touch', false)).toBeNull();
    expect(gripOf('touch', true)).toBeNull();
    expect(gripOf('mouse', true)).toBeNull();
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

  test('Enter picks up the part whose kind is nearest what was typed, before one matched only by what it says', () => {
    for (const typed of ['deploy', 'production', 'unit tests', 'Worker cheap']) {
      const kept = rows.filter(row => matches(row, typed));
      // The part named comes last among the parts kept, so a match by its line alone would come first.
      const named = [...kept].sort((a, b) => Number(a.kind === typed.toLowerCase()) - Number(b.kind === typed.toLowerCase()));
      expect(named.length).toBeGreaterThan(0);
      expect(pickOf(named, typed)?.kind).toBe(typed.toLowerCase());
    }
    const work = rows.filter(row => matches(row, 'work'));
    expect(pickOf(work, 'work')?.kind.startsWith('work')).toBe(true);
    expect(pickOf([], 'deploy')).toBeUndefined();
  });
});
