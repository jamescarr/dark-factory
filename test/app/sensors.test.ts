import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { readings, seenReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';
import { seenScores } from '../../src/engine/scores';
import { GROUPS, reported, sightOf } from '../../src/engine/sight';
import { bankReadings, stripReadings, written } from '../../src/app/money';
import { reveals, sensorGroups, type Reporter } from '../../src/app/sensors';

const keys = (list: readonly { key: string }[]) => list.map(r => r.key);

/** What the strip, the bank line and the score panel show of a run: the same reads `paint` makes. */
function screen(run: Run) {
  const seen = seenReadings(run.world);
  const placed: Reporter[] = [];
  for (const part of run.world.parts.values()) {
    const row = RULES.parts.get(part.kind)!;
    if (row.reports.length > 0) placed.push(row);
  }
  return {
    bank: keys(bankReadings(seen)),
    groups: sensorGroups(placed, stripReadings(seen)),
    scores: keys(seenScores(run.world)),
  };
}

function runWith(...kinds: string[]): { run: Run; ids: number[] } {
  const run = openRun(new Run(RULES, 1));
  const ids: number[] = [];
  kinds.forEach((kind, i) => {
    expect(run.submit({ type: 'place', kind, x: 100 + 240 * i, y: 100 })).toBe(true);
    ids.push(run.world.nextPartId - 1);
  });
  for (let i = 0; i < 600; i++) run.step();
  return { run, ids };
}

describe('the strip and the score panel read only what a sensor reports', () => {
  test('an empty board shows the balance, no sensor block and the dark days only', () => {
    const shown = screen(runWith().run);
    expect(shown.bank).toEqual(['balance']);
    expect(shown.groups).toEqual([]);
    expect(shown.scores).toEqual(['longest run of dark days']);
  });

  test('monitoring adds the health group under its name and nothing else', () => {
    const { run } = runWith('monitoring');
    const shown = screen(run);
    expect(shown.groups.map(g => [g.sensor, g.group])).toEqual([['monitoring', 'health']]);
    const shownKeys = keys(shown.groups[0]!.readings);
    expect(shownKeys).toContain('incidents');
    expect(shownKeys).toContain('outage minutes');
    expect(shownKeys).toContain('reputation');
    expect(shown.bank).toEqual(['balance']);
    expect(shown.scores).toEqual(['longest run of dark days']);
  });

  test('a cost meter adds burn under it and runway to the bank line, and the score of runway', () => {
    const { run } = runWith('monitoring', 'cost meter');
    const shown = screen(run);
    expect(shown.groups.map(g => g.sensor)).toEqual(['monitoring', 'cost meter']);
    const spend = keys(shown.groups[1]!.readings);
    expect(spend).toContain('burn');
    expect(spend).not.toContain('runway');
    expect(spend).not.toContain('root tank');
    expect(shown.bank).toEqual(['balance', 'runway']);
    expect(shown.scores).toEqual(['longest run of dark days', 'months of runway']);
  });

  test('margin and token spend per revenue dollar need both the market and the spend', () => {
    expect(screen(runWith('analytics').run).scores).toEqual(['longest run of dark days']);
    expect(screen(runWith('analytics', 'cost meter').run).scores).toEqual([
      'longest run of dark days',
      'months of runway',
      'margin',
      'token spend per revenue dollar',
    ]);
  });

  test('with all four sensors every group shows, and each reading sits in the group of its sensor only', () => {
    const { run } = runWith('monitoring', 'metrics', 'analytics', 'cost meter');
    const shown = screen(run);
    expect(shown.groups.map(g => g.group)).toEqual(['health', 'delivery', 'market', 'spend']);
    for (const group of shown.groups) for (const reading of group.readings) expect(sightOf(reading.key)).toBe(group.group);
    const all = shown.groups.flatMap(g => keys(g.readings));
    expect(new Set(all).size).toBe(all.length);
    for (const key of keys(readings(run.world))) {
      if (sightOf(key) === 'never') expect(all).not.toContain(key);
    }
  });

  test('removing a sensor takes its group away at once, with no restart', () => {
    const { run, ids } = runWith('monitoring', 'cost meter');
    expect(run.submit({ type: 'remove', id: ids[1]! })).toBe(true);
    let shown = screen(run);
    expect(shown.groups.map(g => g.sensor)).toEqual(['monitoring']);
    expect(shown.bank).toEqual(['balance']);
    expect(shown.scores).toEqual(['longest run of dark days']);
    expect(run.submit({ type: 'remove', id: ids[0]! })).toBe(true);
    shown = screen(run);
    expect(shown.groups).toEqual([]);
  });

  test('two sensors of one kind show their group once, under the first', () => {
    const { run } = runWith('monitoring', 'monitoring');
    expect(screen(run).groups.map(g => g.key)).toEqual(['monitoring/health']);
  });

  test('the blocks agree with the groups the engine says are reported', () => {
    const { run } = runWith('metrics', 'analytics');
    expect(new Set(screen(run).groups.map(g => g.group))).toEqual(new Set(reported(run.world)));
  });
});

describe('a sensor in the palette says what it reveals', () => {
  test('every group has a phrase, and a sensor says one line naming each of its groups', () => {
    const sensors = [...RULES.parts.values()].filter(row => row.reports.length > 0);
    expect(new Set(sensors.flatMap(s => s.reports))).toEqual(new Set(GROUPS));
    for (const row of sensors) {
      const line = reveals(row);
      expect(line).toMatch(/^Shows .+\.$/);
      expect(line).not.toContain('\n');
    }
    expect(reveals(RULES.parts.get('monitoring')!)).toContain('outage minutes');
    expect(reveals(RULES.parts.get('cost meter')!)).toContain('runway');
  });

  test('a part that reports nothing says nothing', () => {
    for (const row of RULES.parts.values()) if (row.reports.length === 0) expect(reveals(row)).toBe('');
  });
});

describe('what a sensor shows is written with units', () => {
  test('the groups carry money, minutes and a rate with their units', () => {
    expect(written({ key: 'burn', value: 4000 })).toBe('$4,000 a month');
    expect(written({ key: 'change lead time', value: 12 })).toBe('12 min');
    expect(written({ key: 'outage minutes', value: 30 })).toBe('30');
  });
});
