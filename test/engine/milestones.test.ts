import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { parseCommand, refusal } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkMilestone, partsUnlocked } from '../../src/engine/milestone';
import { MILESTONES } from '../../src/engine/milestones';
import { REASONS } from '../../src/engine/reasons';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { restore, parseSave, Run } from '../../src/engine/run';
import { milestonesOf } from '../../src/engine/systems/milestones';
import { emit } from '../../src/engine/world';
import { box } from './fixture';

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const place = (kind: string) => ({ type: 'place', kind, x: 0, y: 0 }) as const;

/** The shipped rules played by a bot from the empty board until `until` holds or `days` pass. */
function playUntil(bot: string, days: number, until: (run: Run) => boolean, seed = 1): Run {
  const run = new Run(RULES, seed);
  const policy = BOTS.find(b => b.name === bot)!.start();
  while (run.world.t < days * CLOCK.minutesPerDay && !until(run)) {
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }
  return run;
}

describe('the milestones registry', () => {
  test('every part row unlocks at a milestone that exists, and the start parts unlock at none', () => {
    const names = new Set(MILESTONES.map(m => m.name));
    for (const row of RULES.parts.values()) if (row.unlock !== '') expect(names.has(row.unlock)).toBe(true);
    const start = [...RULES.parts.values()].filter(row => row.unlock === '' && !row.scripted).map(row => row.kind);
    expect(start.sort()).toEqual(['deploy', 'drop', 'production', 'worker cheap']);
  });

  test('rows are sorted and uniquely named, and a row that cannot be played is refused', () => {
    const names = MILESTONES.map(m => m.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort());
    expect(() => checkMilestone({ name: 'x', count: 'deploys', level: 0 })).toThrow();
    expect(() => checkMilestone({ name: 'x', count: 'deploys', level: 1, of: 'traffic spike' })).toThrow();
    expect(() => checkMilestone({ name: 'x', count: 'nothing' as 'deploys', level: 1 })).toThrow();
  });

  test('every headless layout but empty starts with open, and empty places nothing', () => {
    for (const layout of LAYOUTS) {
      if (layout.name === 'empty') expect(layout.inputs).toEqual([]);
      else expect(layout.inputs[0]).toEqual({ type: 'open' });
    }
  });
});

describe('a run on the empty layout', () => {
  test('refuses monitoring before the first deploy and takes it after', () => {
    const run = playUntil('ships-fit', 60, r => r.world.unlocks.reached.includes('first deploy'));
    expect(run.world.unlocks.reached).toContain('first deploy');
    const fresh = new Run(RULES, 1);
    expect(fresh.submit(place('monitoring'))).toBe(false);
    expect(fresh.world.parts.size).toBe(0);
    expect(refusal(fresh.world, place('monitoring'))).toBe(REASONS.notUnlocked);
    expect(fresh.submit(place('worker cheap'))).toBe(true);
    expect(run.submit(place('monitoring'))).toBe(true);
    expect(refusal(run.world, place('monitoring'))).toBeNull();
  });

  test('a refused place leaves the log and the save as they were', () => {
    const run = new Run(RULES, 1);
    const before = run.digest;
    expect(run.submit(place('review'))).toBe(false);
    expect(run.digest).toBe(before);
    expect(run.inputs).toHaveLength(0);
  });

  test('each milestone is reached once, announced once, and the readings agree', () => {
    const run = playUntil('ships-fit', 120, () => false);
    const announced = events(run, 'milestone').map(e => e.data.name);
    expect(announced.length).toBeGreaterThan(0);
    expect(new Set(announced).size).toBe(announced.length);
    expect(announced).toEqual(run.world.unlocks.reached);
    const all = read(run);
    expect(all.milestones).toBe(announced.join(', '));
    const { unlocked, of } = partsUnlocked(run.world);
    expect(all['parts unlocked']).toBe(`${unlocked} of ${of}`);
    expect(unlocked).toBeGreaterThan(4);
    expect(announced[0]).toBe('first deploy');
  });

  test('the first deploy is the first release live, and the first incident the first one opened', () => {
    const run = playUntil('ships-fit', 120, () => false);
    const at = (name: string) => events(run, 'milestone').find(e => e.data.name === name)?.t;
    const live = run.world.log.events.find(e => e.kind === 'deploy' && e.data.op === 'live');
    expect(at('first deploy')).toBeGreaterThanOrEqual(live!.t);
    const opened = run.world.log.events.find(e => e.kind === 'incident' && e.data.op === 'opened');
    expect(at('first incident')).toBeGreaterThanOrEqual(opened!.t);
    expect(at('first deploy')).toBeLessThanOrEqual(live!.t + 1);
  });

  test('a run with its milestones replays from its saved text', () => {
    const run = playUntil('ships-fit', 60, () => false);
    const saved = parseSave(JSON.stringify(run.save()))!;
    expect(restore(RULES, saved)?.digest).toBe(run.digest);
  });
});

describe('open', () => {
  test('unlocks every part at once, and says so once', () => {
    const run = new Run(RULES, 1);
    const shelf = [...RULES.parts.values()].filter(row => !row.scripted).length;
    expect(read(run)['parts unlocked']).toBe(`4 of ${shelf}`);
    expect(read(run).milestones).toBe('none');
    expect(run.submit({ type: 'open' })).toBe(true);
    expect(run.submit({ type: 'open' })).toBe(true);
    expect(events(run, 'open')).toHaveLength(1);
    expect(read(run)['parts unlocked']).toBe(`${shelf} of ${shelf}`);
    expect(read(run).milestones).toBe('none');
    for (const row of RULES.parts.values()) if (!row.scripted) expect(run.submit(place(row.kind))).toBe(true);
  });

  test('parses from storage and replays', () => {
    expect(parseCommand({ type: 'open', extra: 1 })).toEqual({ type: 'open' });
    const run = new Run(RULES, 1);
    run.submit({ type: 'open' });
    run.submit(place('review'));
    for (let i = 0; i < 100; i++) run.step();
    const saved = parseSave(JSON.stringify(run.save()))!;
    expect(restore(RULES, saved)?.digest).toBe(run.digest);
  });
});

describe('a milestone', () => {
  const rules = (...rows: Parameters<typeof milestonesOf>[0][number][]) => makeRules({ parts: [box], systems: [milestonesOf(rows)], acts: [] });
  const merged = (run: Run) => emit(run.world, 'item', { op: 'merged', id: 1 });

  test('stays reached when its count falls, and emits one event however far the count goes', () => {
    const run = new Run(rules({ name: 'three subscribers', count: 'subscribers', level: 3 }, { name: 'two merges', count: 'merges', level: 2 }), 1);
    emit(run.world, 'subscribers', { segment: 'a', count: 2 });
    run.step();
    expect(events(run, 'milestone')).toHaveLength(0);
    emit(run.world, 'subscribers', { segment: 'b', count: 1 });
    run.step();
    expect(run.world.unlocks.reached).toEqual(['three subscribers']);
    emit(run.world, 'subscribers', { segment: 'a', count: 0 });
    emit(run.world, 'subscribers', { segment: 'b', count: 0 });
    merged(run);
    merged(run);
    merged(run);
    run.step();
    run.step();
    expect(run.world.unlocks.reached).toEqual(['three subscribers', 'two merges']);
    expect(events(run, 'milestone').map(e => e.data.name)).toEqual(['three subscribers', 'two merges']);
  });

  test('counts only the outside event it names', () => {
    const run = new Run(rules({ name: 'a spike', count: 'outside events', of: 'traffic spike', level: 1 }), 1);
    emit(run.world, 'outside', { event: 'flaky ci' });
    run.step();
    expect(run.world.unlocks.reached).toEqual([]);
    emit(run.world, 'outside', { event: 'traffic spike' });
    run.step();
    expect(run.world.unlocks.reached).toEqual(['a spike']);
  });

  test('is part of the rules revision, so a new level retires old saves', () => {
    const a = rules({ name: 'm', count: 'deploys', level: 1 });
    const b = rules({ name: 'm', count: 'deploys', level: 2 });
    expect(a.revision).not.toBe(b.revision);
  });
});
