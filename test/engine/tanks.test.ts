import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { ACTS } from '../../src/engine/acts';
import { drawReserve } from '../../src/engine/budget';
import { RULES } from '../../src/engine/catalog';
import { heldForPlayer } from '../../src/engine/factory';
import { parseCommand, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { flow } from '../../src/engine/systems/flow';
import { ledgerSystem, LEDGER } from '../../src/engine/systems/ledger';
import { tanks as tanksSystem } from '../../src/engine/systems/tanks';
import { TANKS } from '../../src/engine/tank';

const DAY = 1440;
const idle = BOTS.find(b => b.name === 'idle')!;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

function summary(name: string, seed: number, days: number): Record<string, string> {
  const { lines, replayMatches } = play(RULES, { layout: layout(name), bot: idle, days, seed });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
}

function started(commands: readonly Command[], seed = 1, rules = RULES): Run {
  const run = openRun(new Run(rules, seed));
  for (const c of commands) expect(run.submit(c)).toBe(true);
  return run;
}

function runTo(run: Run, day: number): Run {
  while (run.world.t < day * DAY && run.world.ended === null) run.step();
  return run;
}

const place = (kind: string, y = 0): Command => ({ type: 'place', kind, x: 0, y });
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });
const fund = (tank: 'root' | 'reserve', amount: number): Command => ({ type: 'fund', tank, amount });

/** Fixture 1 makes `count` changes of fields all at `quality`, one every `every` minutes. */
const stream = (count: number, quality: number, every = 90): Command[] => [
  place('fixture'),
  set(1, 'item', 1),
  set(1, 'every', every),
  set(1, 'count', count),
  ...(['correctness', 'fit', 'operability', 'maintainability'] as const).filter(() => quality !== 1).map(f => set(1, f, quality)),
];

/** Every token there is: in the root, the reserve, a part's tank, an item's tank, or spent. */
function tokens(run: Run): number {
  const { tanks } = run.world;
  let total = tanks.root + tanks.reserve + tanks.spent;
  for (const level of tanks.parts.values()) total += level;
  for (const item of tanks.items.values()) total += item.level;
  return total;
}

const held = (lines: Record<string, string>) => Number(lines['held for player']!.split(' of ')[0]);
const startedPasses = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'started').length;
const events = (run: Run, op: string) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === op);

describe('strict gates, cheap worker, large and small tanks', () => {
  test('large tanks spend the root tank on a few items; small tanks hand them to the player and keep shipping', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const large = summary('loop-strict-large-tanks', seed, 30);
      const small = summary('loop-strict-small-tanks', seed, 30);
      expect(large['root tank']).toBe('0');
      expect(Number(large['tank spend']) + Number(large['part and item tanks'])).toBe(TANKS.start);
      expect(Number(large['gave up'])).toBe(0);
      expect(Number(small['gave up'])).toBeGreaterThan(0);
      expect(held(small)).toBeGreaterThan(0);
      expect(Number(small.merged)).toBeGreaterThan(Number(large.merged));
      expect(Number(small['root tank'])).toBeGreaterThan(0);
    }
  });

  test('in the large layout a handful of hard tickets take almost every run; in the small one none runs long', () => {
    const attempts = (name: string) => {
      const run = runTo(started(layout(name).inputs), 30);
      const byItem = new Map<number, number>();
      for (const e of run.world.log.events) if (e.kind === 'run') byItem.set(e.data.id as number, e.data.attempt as number);
      const reworks = [...byItem.values()].reduce((sum, a) => sum + a - 1, 0);
      return { longest: [...byItem.values()].filter(a => a > 10).length, reworks };
    };
    const large = attempts('loop-strict-large-tanks');
    const small = attempts('loop-strict-small-tanks');
    expect(large.longest).toBeGreaterThan(0);
    expect(large.longest).toBeLessThan(20);
    expect(large.reworks).toBeGreaterThan(500);
    expect(small.longest).toBe(0);
    expect(small.reworks).toBeLessThan(large.reworks);
  });

  test('the small tanks keep shipping until the end of the month', () => {
    const merged = (days: number) => Number(summary('loop-strict-small-tanks', 1, days).merged);
    expect(merged(30) - merged(15)).toBeGreaterThan(50);
  });

  test('tokens spent on what ran dry stay spent: the part and item tanks never give them back', () => {
    const run = runTo(started(layout('loop-strict-small-tanks').inputs), 30);
    const dry = events(run, 'gave up').map(e => e.data.id as number);
    expect(dry.length).toBeGreaterThan(0);
    for (const id of dry) expect(run.world.tanks.items.get(id)!.level).toBe(0);
    expect(tokens(run)).toBe(TANKS.start);
  });
});

describe('the tanks hold every token', () => {
  test('root, reserve, parts, items and what was spent add up to the start and what was funded, at every hour of a loop', () => {
    const run = started([...layout('loop').inputs, fund('root', 700), fund('reserve', 50)]);
    for (let hour = 0; hour < 5 * 24; hour++) {
      for (let i = 0; i < 60; i++) run.step();
      expect(tokens(run)).toBeCloseTo(TANKS.start + 750, 9);
    }
    expect(run.world.tanks.spent).toBeGreaterThan(0);
  });

  test('a part taken off the board returns its tank and its items’ tanks to the root', () => {
    const run = started([...layout('loop-strict-large-tanks').inputs]);
    for (let i = 0; i < 3 * DAY; i++) run.step();
    expect(run.submit({ type: 'remove', id: 3 })).toBe(true);
    expect(run.world.tanks.parts.has(3)).toBe(false);
    expect(tokens(run)).toBe(TANKS.start);
    run.step();
    expect(tokens(run)).toBe(TANKS.start);
  });

  test('lowering a part’s tank sends the excess back to the root', () => {
    const full = RULES.parts.get('worker mid')!.settings.find(x => x.name === 'tank')!.value;
    const run = started([place('worker mid')]);
    run.step();
    expect(run.world.tanks.parts.get(1)).toBe(full);
    expect(run.world.tanks.root).toBe(TANKS.start - full);
    expect(run.submit(set(1, 'tank', full - 20))).toBe(true);
    run.step();
    expect(run.world.tanks.parts.get(1)).toBe(full - 20);
    expect(run.world.tanks.root).toBe(TANKS.start - full + 20);
  });
});

describe('no layout loops forever', () => {
  test('a gate that sends what it fails back to itself passes a change a bounded number of times, then the change gives up', () => {
    let looped = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = runTo(started([...stream(1, 0.1), place('unit tests'), wire(1, 'changes', 2, 'in'), wire(2, 'failed', 2, 'in')], seed), 1);
      const passes = startedPasses(run);
      expect(passes).toBeLessThanOrEqual(TANKS.item / TANKS.pass + 2);
      const after = startedPasses(runTo(run, 5));
      expect(after).toBe(passes);
      if (passes > 5) {
        looped += 1;
        expect(run.world.stations.get(2)!.outlets.get('gave up')!.items).toEqual([1]);
        expect(heldForPlayer(run.world)).toBe(1);
      }
    }
    expect(looped).toBeGreaterThan(0);
  });

  test('a part that cannot fail loops an item a bounded number of times, then the item waits at its door', () => {
    const run = runTo(started([...stream(1, 1), place('merge'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 2, 'in')]), 1);
    const passes = startedPasses(run);
    expect(passes).toBeGreaterThan(10);
    expect(passes).toBeLessThanOrEqual(TANKS.item / TANKS.pass + 2);
    expect(startedPasses(runTo(run, 5))).toBe(passes);
    expect(run.world.stations.get(2)!.queues.get('in')!.items).toEqual([1]);
  });

  test('a copy loop makes a bounded number of items: each copy takes half the tank of the item it came from', () => {
    const commands = [...stream(1, 1), place('unit tests'), place('merge'), wire(1, 'changes', 2, 'in'), wire(2, 'done', 2, 'in'), wire(2, 'done', 3, 'in'), { type: 'rule', id: 2, port: 'done', rule: 'copy to each' } as const];
    const run = runTo(started(commands), 1);
    const passes = startedPasses(run);
    const items = run.world.items.size;
    expect(items).toBeGreaterThan(5);
    expect(items).toBeLessThan(100);
    expect(runTo(run, 6).world.items.size).toBe(items);
    expect(startedPasses(run)).toBe(passes);
    expect(tokens(run)).toBe(TANKS.start);
  });
});

describe('gave up', () => {
  /** Hard tickets to a cheap worker with a small tank behind strict unit tests; what it gives up is wired by `onGaveUp`. */
  const hard = (tank: number, ...onGaveUp: Command[]): Command[] => [
    place('fixture'),
    set(1, 'difficulty', 1),
    set(1, 'every', 300),
    set(1, 'count', 6),
    place('worker cheap'),
    set(2, 'effort', 2),
    set(2, 'tank', tank),
    place('unit tests'),
    place('merge'),
    wire(1, 'tickets', 2, 'tickets'),
    wire(2, 'done', 3, 'in'),
    wire(3, 'failed', 2, 'rework'),
    wire(3, 'done', 4, 'in'),
    ...onGaveUp,
  ];

  test('unwired, an item with nothing left goes to the player', () => {
    const run = runTo(started(hard(15)), 5);
    const gaveUp = events(run, 'gave up');
    expect(gaveUp.length).toBeGreaterThan(0);
    expect(run.world.stations.get(2)!.outlets.get('gave up')!.items.length).toBe(gaveUp.length);
    expect(heldForPlayer(run.world)).toBeGreaterThan(0);
    for (const e of gaveUp) expect(e.data.part).toBe(2);
  });

  test('a ticket never gives up: with nothing to pay with it waits in the queue', () => {
    const run = runTo(started(hard(0)), 3);
    expect(events(run, 'gave up')).toEqual([]);
    expect(run.world.stations.get(2)!.queues.get('tickets')!.items.length).toBeGreaterThan(0);
    expect(startedPasses(run)).toBe(0);
  });

  test('wired to a stronger worker, it is filled from that worker’s tank and run again', () => {
    const run = runTo(started(hard(15, place('worker top'), wire(2, 'gave up', 5, 'rework'), wire(5, 'done', 3, 'in'), set(5, 'tank', 300))), 8);
    const ids = events(run, 'gave up').map(e => e.data.id as number);
    expect(ids.length).toBeGreaterThan(0);
    const topRuns = run.world.log.events.filter(e => e.kind === 'run' && e.data.tier === 'top');
    expect(topRuns.length).toBeGreaterThan(0);
    for (const e of topRuns) expect(ids).toContain(e.data.id as number);
    expect(heldForPlayer(run.world)).toBeLessThan(events(run, 'out').length);
    expect(tokens(run)).toBe(TANKS.start);
  });

  test('wired to a drop, it leaves the board and what it had left goes back to the root', () => {
    const run = runTo(started(hard(15, place('drop'), wire(2, 'gave up', 5, 'in'))), 8);
    const ids = events(run, 'gave up').map(e => e.data.id as number);
    expect(ids.length).toBeGreaterThan(0);
    const dropped = events(run, 'discarded').filter(e => e.data.part === 5).map(e => e.data.id as number);
    expect(dropped).toEqual(ids);
    for (const id of ids) {
      expect(run.world.items.has(id)).toBe(false);
      expect(run.world.tanks.items.has(id)).toBe(false);
    }
    expect(run.world.stations.get(2)!.outlets.get('gave up')!.items).toEqual([]);
    expect(tokens(run)).toBe(TANKS.start);
    expect(run.world.tanks.spent).toBeGreaterThan(0);
  });
});

/** The ledger with no credits and no overhead, so every bill is paid from what was funded or from cash. */
const bare = makeRules({
  parts: PARTS,
  systems: [flow, ledgerSystem({ ...LEDGER, tokenCredit: 0, cloudCredit: 0, ciCredit: 0, overheadPerMonth: 0 }), tanksSystem],
  acts: ACTS,
});

describe('funding', () => {
  const hog = [place('worker top', 100), set(1, 'tank', 5000)];
  const feed = [place('fixture', 200), set(2, 'every', 30), set(2, 'count', 10000), place('worker mid', 300), wire(2, 'tickets', 3, 'tickets')];

  test('with the root dry a worker pulls no ticket; funding the root starts it again; the player’s cash pays', () => {
    const run = started([...hog, ...feed], 1, bare);
    runTo(run, 1);
    expect(run.world.tanks.root).toBe(0);
    expect(startedPasses(run)).toBe(0);
    const before = Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
    expect(run.submit(fund('root', 200))).toBe(true);
    runTo(run, 2);
    const after = Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
    expect(startedPasses(run)).toBeGreaterThan(5);
    expect(after['prepaid tokens']).toBe(200 - run.world.tanks.spent);
    expect(after.balance).toBe((before.balance as number) - 200);
  });

  test('funding the root again, a dry run that was starved of tokens starts and the hog’s removal frees its tank', () => {
    const run = started([...hog, ...feed]);
    runTo(run, 1);
    expect(startedPasses(run)).toBe(0);
    expect(run.submit({ type: 'remove', id: 1 })).toBe(true);
    runTo(run, 2);
    expect(startedPasses(run)).toBeGreaterThan(5);
  });

  test('funding pays cash now, and the tokens’ costs draw on what was paid before they touch cash', () => {
    const run = started([...layout('loop').inputs, fund('root', 1000)], 1, bare);
    const cash = (r: Run) => Number(readings(r.world).find(x => x.key === 'balance')!.value);
    expect(cash(run)).toBe(LEDGER.cash - 1000);
    expect(run.world.tanks.root).toBe(TANKS.start + 1000);
    runTo(run, 3);
    const tokenBills = run.world.log.events.filter(e => e.kind === 'cost' && e.data.account === 'tokens').reduce((s, e) => s + (e.data.amount as number), 0);
    const otherBills = run.world.log.events.filter(e => e.kind === 'cost' && e.data.account !== 'tokens').reduce((s, e) => s + (e.data.amount as number), 0);
    expect(tokenBills).toBeGreaterThan(0);
    expect(tokenBills).toBeLessThan(1000);
    expect(cash(run)).toBeCloseTo(LEDGER.cash - 1000 - otherBills, 6);
    expect(Number(readings(run.world).find(x => x.key === 'prepaid tokens')!.value)).toBeCloseTo(1000 - tokenBills, 6);
  });

  test('revenue never refills the root tank', () => {
    const run = runTo(started(layout('ship-fit').inputs), 120);
    expect(run.world.money.revenue).toBeGreaterThan(0);
    expect(run.world.tanks.root).toBe(TANKS.start);
  });

  test('a fund that would take cash below zero ends the run', () => {
    const run = started([fund('root', LEDGER.cash + 1)]);
    expect(run.world.ended).toBe('out of cash');
  });

  test('a save with a fund replays to the same run', () => {
    const run = runTo(started([...layout('loop').inputs, fund('root', 300), fund('reserve', 20)]), 3);
    const saved = parseSave(JSON.stringify(run.save()));
    const again = saved ? restore(RULES, saved) : null;
    expect(again?.digest).toBe(run.digest);
    expect(again?.world.tanks.reserve).toBe(20);
  });

  test('a fund of nothing, of less than nothing, or of a tank that is not there is refused and not saved', () => {
    const run = new Run(RULES, 1);
    for (const bad of [fund('root', 0), fund('root', -5), fund('root', NaN), { type: 'fund', tank: 'part', amount: 5 } as unknown as Command]) {
      expect(run.submit(bad)).toBe(false);
    }
    expect(run.inputs).toEqual([]);
    expect(parseCommand({ type: 'fund', tank: 'root', amount: 5, extra: 1 })).toEqual(fund('root', 5));
    expect(parseCommand({ type: 'fund', tank: 'root', amount: 0 })).toBeNull();
    expect(parseCommand({ type: 'fund', tank: 'bank', amount: 5 })).toBeNull();
    expect(parseCommand({ type: 'fund', tank: 'root', amount: 'a lot' })).toBeNull();
  });
});

describe('the reserve', () => {
  test('no flow draws on it; only a draw takes from it, and a draw of more than it holds takes nothing', () => {
    const run = runTo(started([...layout('loop-strict-large-tanks').inputs, fund('reserve', 100)]), 30);
    expect(run.world.tanks.root).toBe(0);
    expect(run.world.tanks.reserve).toBe(100);
    expect(drawReserve(run.world, 60)).toBe(true);
    expect(run.world.tanks.reserve).toBe(40);
    expect(drawReserve(run.world, 60)).toBe(false);
    expect(drawReserve(run.world, 0)).toBe(false);
    expect(run.world.tanks.reserve).toBe(40);
  });
});

describe('rows', () => {
  test('a worker may give up without a failed port, a part with a failed port must have all three, and only a drop may take work and have no done port', () => {
    const inn = { name: 'in', dir: 'in' as const, carries: 'change' as const, queue: 1 };
    const out = (name: string) => ({ name, dir: 'out' as const, carries: 'change' as const });
    expect(() => checkRow(partRow({ kind: 'x', role: 'worker', ports: [inn, out('done'), out('gave up')] }))).not.toThrow();
    expect(() => checkRow(partRow({ kind: 'x', role: 'worker', ports: [inn, out('done'), out('failed')] }))).toThrow('done, failed and gave up');
    expect(() => checkRow(partRow({ kind: 'x', role: 'worker', ports: [inn] }))).toThrow('has a done port');
    expect(() => checkRow(partRow({ kind: 'x', role: 'worker', ports: [inn], drops: true }))).not.toThrow();
  });
});
