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
  test('every part row unlocks at a milestone that exists, and only the three rewards for scale wait for one', () => {
    const names = new Set(MILESTONES.map(m => m.name));
    for (const row of RULES.parts.values()) if (row.unlock !== '') expect(names.has(row.unlock)).toBe(true);
    const locked = [...RULES.parts.values()].filter(row => row.unlock !== '' && !row.scripted);
    expect(locked.map(row => row.kind).sort()).toEqual(['chaos', 'error budget', 'support desk']);
    for (const row of locked) expect(row.unlock).toBe('hundred subscribers');
    expect(MILESTONES.map(m => m.name)).toEqual(['hundred subscribers']);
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
  test('takes monitoring, worker top and digital twin at minute 0, and refuses support desk until the company has 100 subscribers', () => {
    const fresh = new Run(RULES, 1);
    ['monitoring', 'worker top', 'digital twin'].forEach((kind, i) => expect(fresh.submit({ type: 'place', kind, x: 240 * i, y: 0 })).toBe(true));
    expect(fresh.world.t).toBe(0);
    expect(fresh.world.parts.size).toBe(3);
    expect(refusal(fresh.world, place('support desk'))).toBe(REASONS.notUnlocked);
    expect(fresh.submit(place('support desk'))).toBe(false);
    const growing = playUntil('ships-fit', 120, r => Number(read(r).subscribers) >= 50);
    expect(Number(read(growing).subscribers)).toBeLessThan(100);
    expect(refusal(growing.world, place('support desk'))).toBe(REASONS.notUnlocked);
    const grown = playUntil('ships-fit', 120, r => r.world.unlocks.reached.includes('hundred subscribers'));
    expect(Number(read(grown).subscribers)).toBeGreaterThanOrEqual(100);
    expect(refusal(grown.world, place('support desk'))).toBeNull();
  });

  test('a refused place leaves the log and the save as they were', () => {
    const run = new Run(RULES, 1);
    const before = run.digest;
    expect(run.submit(place('support desk'))).toBe(false);
    expect(run.digest).toBe(before);
    expect(run.inputs).toHaveLength(0);
  });

  test('the milestone is reached once, announced once, and the readings agree', () => {
    const run = playUntil('ships-fit', 120, () => false);
    const announced = events(run, 'milestone').map(e => e.data.name);
    expect(announced).toEqual(['hundred subscribers']);
    expect(announced).toEqual(run.world.unlocks.reached);
    const all = read(run);
    expect(all.milestones).toBe(announced.join(', '));
    const { unlocked, of } = partsUnlocked(run.world);
    expect(all['parts unlocked']).toBe(`${unlocked} of ${of}`);
    expect(unlocked).toBe(of);
  });

  test('a hundred subscribers is reached on the tick the market counts the hundredth, or the one after', () => {
    const run = playUntil('ships-fit', 120, () => false);
    const counts = new Map<string, number>();
    const hundredth = run.world.log.events.find(e => {
      if (e.kind !== 'subscribers') return false;
      counts.set(e.data.segment as string, e.data.count as number);
      return [...counts.values()].reduce((a, b) => a + b, 0) >= 100;
    });
    const at = events(run, 'milestone').find(e => e.data.name === 'hundred subscribers')?.t;
    expect(at).toBeGreaterThanOrEqual(hundredth!.t);
    expect(at).toBeLessThanOrEqual(hundredth!.t + 1);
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
    expect(read(run)['parts unlocked']).toBe(`${shelf - 3} of ${shelf}`);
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

  test('counts releases live, incidents opened, injections landed, conflicts caught and model events announced', () => {
    const run = new Run(
      rules(
        { name: 'a deploy', count: 'deploys', level: 1 },
        { name: 'an incident', count: 'incidents', level: 1 },
        { name: 'an injection', count: 'injections', level: 1 },
        { name: 'a conflict', count: 'conflicts', level: 1 },
        { name: 'a model event', count: 'model events', level: 1 },
      ),
      1,
    );
    emit(run.world, 'deploy', { op: 'started' });
    emit(run.world, 'incident', { op: 'closed' });
    emit(run.world, 'item', { op: 'caught', conflict: false });
    emit(run.world, 'version', { op: 'drift' });
    run.step();
    expect(run.world.unlocks.reached).toEqual([]);
    emit(run.world, 'deploy', { op: 'live' });
    emit(run.world, 'incident', { op: 'opened', injection: false });
    emit(run.world, 'version', { op: 'new' });
    run.step();
    expect(run.world.unlocks.reached).toEqual(['a deploy', 'an incident', 'a model event']);
    emit(run.world, 'incident', { op: 'opened', injection: true });
    emit(run.world, 'item', { op: 'caught', conflict: true });
    run.step();
    expect(run.world.unlocks.reached).toEqual(['a deploy', 'an incident', 'a model event', 'an injection', 'a conflict']);
  });
});
