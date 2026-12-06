import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { PROTECTED } from '../../src/engine/check';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { DEFECT, QUALITY, type Change, type FailureReport, type QualityField } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow, passPorts, type PartRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { ROLL, removes, terms, type RunOf } from '../../src/engine/roll';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';
import { flow } from '../../src/engine/systems/flow';

const DAY = CLOCK.minutesPerDay;
// Enough users that a latent defect fires on the first day it is dealt.
const CROWD = 1e9;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!.inputs;
const started = (name: string, seed = 1): Run => {
  const run = openRun(new Run(RULES, seed));
  send(run, ...layout(name));
  return run;
};
const summary = (name: string, days: number, options: { bot?: string; users?: number } = {}) => {
  const { lines, replayMatches } = play(RULES, {
    layout: LAYOUTS.find(l => l.name === name)!,
    bot: BOTS.find(b => b.name === (options.bot ?? 'idle'))!,
    days,
    seed: 1,
    users: options.users,
  });
  expect(replayMatches).toBe(true);
  return Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(': ') + 2)]));
};

type Spec = Partial<Record<QualityField, number>>;

/**
 * A deploy (part 1) that fires on merge, a production (part 2), a crowd, one fixture per spec that makes one merged change, then `parts`.
 * The deck is off: these tests are about the incidents escaped defects open, not the outside's.
 */
function shipping(specs: Spec[], parts: string[] = []): Run {
  const run = openRun(new Run(RULES, 1));
  send(
    run,
    { type: 'deck', dealt: false },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 1, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'traffic', users: CROWD },
  );
  for (const quality of specs) {
    const id = run.world.nextPartId;
    const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
    send(
      run,
      { type: 'place', kind: 'fixture', x: 0, y: id * 160 },
      set('item', 1),
      set('count', 1),
      set('every', 10),
      set('merged', 1),
      ...Object.entries(quality).map(([field, value]) => set(field, value)),
      { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' },
    );
  }
  for (const kind of parts) send(run, { type: 'place', kind, x: 0, y: 900 });
  return run;
}

/** Lets every incident open and be detected, has the hand respond to each four times, and runs on until they close. */
function closeAll(run: Run): void {
  runTo(run, 5 * DAY);
  const open = [...run.world.production.incidents.keys()];
  expect(open.length).toBeGreaterThan(0);
  for (const incident of open) for (let i = 0; i < 4; i++) send(run, { type: 'act', act: 'respond', args: { incident } });
  runTo(run, 30 * DAY);
  expect(read(run)['incidents open']).toBe(0);
}

const written = (run: Run) =>
  run.world.log.events.filter(e => e.kind === 'check' && e.data.op === 'written').map(e => e.data.field);

describe('a postmortem', () => {
  test('turns a closed incident into a permanent check for its defect class, once, and another class into another', () => {
    const one = shipping([{ correctness: 0 }], ['postmortem']);
    closeAll(one);
    expect(written(one)).toEqual(['correctness']);
    expect(read(one)['permanent checks']).toBe(1);

    const twice = shipping([{ correctness: 0 }, { correctness: 0.1 }], ['postmortem']);
    closeAll(twice);
    expect(read(twice)['incidents closed']).toBe(2);
    expect(written(twice)).toEqual(['correctness']);

    const both = shipping([{ correctness: 0, operability: 0 }], ['postmortem']);
    closeAll(both);
    expect([...both.world.permanent].sort()).toEqual(['correctness', 'operability']);
    expect(written(both)).toHaveLength(2);
  });

  test('teaches nothing when no postmortem part is placed, and nothing while an incident is still open', () => {
    const none = shipping([{ correctness: 0 }]);
    closeAll(none);
    expect(read(none)['incidents closed']).toBe(1);
    expect(none.world.permanent.size).toBe(0);
    expect(written(none)).toEqual([]);

    const open = shipping([{ correctness: 0 }], ['postmortem']);
    runTo(open, 5 * DAY);
    expect(read(open)['incidents open']).toBe(1);
    expect(open.world.permanent.size).toBe(0);
  });
});

describe('a permanent check', () => {
  /** Fixture 1 makes `count` changes with a correctness fault and sends them to `kind`, part 2. */
  function gated(kind: string, count: number): Run {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 3 },
      { type: 'set', id: 1, setting: 'count', value: count },
      { type: 'set', id: 1, setting: 'correctness', value: 0.3 },
      { type: 'place', kind, x: 240, y: 0 },
      { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
    );
    return run;
  }
  const held = (run: Run, port: string) => run.world.stations.get(2)!.outlets.get(port)!.items.length;

  test('makes the integration suite fail every change with that fault, where it missed some before', () => {
    const before = gated('integration suite', 80);
    runTo(before, 3 * DAY);
    expect(held(before, 'done')).toBeGreaterThan(0);

    const after = gated('integration suite', 80);
    after.world.permanent.add('correctness');
    runTo(after, 3 * DAY);
    expect(held(after, 'done')).toBe(0);
    expect(held(after, 'failed')).toBe(80);
  });

  test('catches only its own class', () => {
    const run = gated('integration suite', 40);
    run.world.permanent.add('operability');
    runTo(run, 3 * DAY);
    const plain = gated('integration suite', 40);
    runTo(plain, 3 * DAY);
    expect(held(run, 'failed')).toBe(held(plain, 'failed'));
  });

  test('adds time and cost to every change the suite works, for each check, and to nothing else', () => {
    const suite = RULES.parts.get('integration suite')!;
    const units = RULES.parts.get('unit tests')!;
    expect(suite.perCheck).not.toBeNull();
    expect(terms(suite, 1, 0)).toEqual({ minutes: suite.time, tokens: suite.cost });
    expect(terms(suite, 1, 3)).toEqual({ minutes: suite.time + 3 * suite.perCheck!.time, tokens: suite.cost + 3 * suite.perCheck!.cost });
    expect(terms(units, 1, 3)).toEqual(terms(units, 1, 0));

    for (const checks of [0, 2]) {
      const run = gated('integration suite', 5);
      for (const field of QUALITY.slice(0, checks)) run.world.permanent.add(field);
      runTo(run, DAY);
      const starts = new Map<number, number>();
      const minutes: number[] = [];
      for (const e of run.world.log.events) {
        if (e.kind !== 'item' || e.data.part !== 2) continue;
        if (e.data.op === 'started') starts.set(e.data.id as number, e.t);
        if (e.data.op === 'out') minutes.push(e.t - starts.get(e.data.id as number)!);
      }
      expect(minutes).toHaveLength(5);
      for (const m of minutes) expect(m).toBe(suite.time + checks * suite.perCheck!.time);
      const bills = run.world.log.events.filter(e => e.kind === 'cost' && e.data.source === 'integration suite').map(e => e.data.amount);
      expect(bills).toEqual(Array(5).fill(suite.cost + checks * suite.perCheck!.cost));
    }
  });

  test('stops that class reaching production on live-postmortem, and each change then costs more to check', () => {
    const run = started('live-postmortem');
    send(run, { type: 'traffic', users: 10000 });
    const bot = BOTS.find(b => b.name === 'on-call')!.start();
    while (run.world.t < 90 * DAY) {
      for (const command of bot(run.world)) run.submit(command);
      run.step();
    }
    const events = run.world.log.events;
    const checks = events.filter(e => e.kind === 'check' && e.data.op === 'written');
    expect(checks.length).toBeGreaterThan(0);
    expect(read(run)['defects past a permanent check']).toBe(0);

    // Quality by change, as its latest run left it; releases carry changes by id.
    const quality = new Map<number, Record<string, number>>();
    const checkedAt = (t: number) => checks.filter(c => c.t <= t).length;
    let leaked = 0;
    let beforeAny = 0;
    const minutes = new Set<number>();
    const starts = new Map<number, number>();
    for (const e of events) {
      if (e.kind === 'run') quality.set(e.data.id as number, Object.fromEntries(QUALITY.map(f => [f, e.data[f] as number])));
      if (e.kind === 'item' && e.data.op === 'released') {
        const q = quality.get(e.data.id as number)!;
        // A change waits for the nightly deploy after the suite looks at it: a check written in that wait did not see it.
        const looked = starts.get(e.data.id as number) ?? e.t;
        for (const c of checks) {
          const field = c.data.field as string;
          if (q[field]! >= DEFECT.below) continue;
          if (c.t <= looked) leaked += 1;
          else beforeAny += 1;
        }
      }
      if (e.kind === 'item' && e.data.part === 4 && e.data.op === 'started') starts.set(e.data.id as number, e.t);
      if (e.kind === 'item' && e.data.part === 4 && e.data.op === 'out') {
        const start = starts.get(e.data.id as number)!;
        const suite = RULES.parts.get('integration suite')!;
        const expected = suite.time + checkedAt(start) * suite.perCheck!.time;
        expect(e.t - start).toBe(expected);
        minutes.add(e.t - start);
      }
    }
    // Before a class had its check, changes with that fault went live; after it, none did.
    expect(beforeAny).toBeGreaterThan(0);
    expect(leaked).toBe(0);
    expect(minutes.size).toBeGreaterThan(1);
  });
});

describe('a false positive', () => {
  /** Fixture 1 makes changes with `quality`; gate part 2 fails each, seeing `sees` with certainty (or nothing at all, falsely); part 3 reworks. */
  function bounced(sees: readonly QualityField[], falsePositiveRate: number, quality: Spec): Run {
    const gate = partRow({
      kind: 'gate',
      role: 'gate',
      ports: passPorts('change', 4, true),
      capacity: 1,
      time: 2,
      cost: 1,
      lens: 'gate',
      catchRates: Object.fromEntries(QUALITY.map(f => [f, sees.includes(f) ? 1 : 0])) as never,
      falsePositiveRate,
      precision: 0.5,
    });
    const rules = makeRules({ parts: [RULES.parts.get('fixture')!, RULES.parts.get('worker mid')!, gate], systems: [flow], acts: [] });
    const run = openRun(new Run(rules, 1));
    send(
      run,
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 5 },
      { type: 'set', id: 1, setting: 'count', value: 3 },
      ...Object.entries(quality).map(([setting, value]): Command => ({ type: 'set', id: 1, setting, value })),
      { type: 'place', kind: 'gate', x: 240, y: 0 },
      { type: 'place', kind: 'worker mid', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
      { type: 'wire', from: 2, fromPort: 'failed', to: 3, toPort: 'rework' },
      { type: 'wire', from: 3, fromPort: 'done', to: 2, toPort: 'in' },
    );
    return run;
  }
  const flowReading = (run: Run, key: string) => flow.readings!(run.world, run.world.state[0] as never).find(r => r.key === key)!.value;
  const workerStarts = (run: Run) => run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'started' && e.data.part === 3).length;

  test('bounces a change it found nothing in, and the run it then costs is burned tokens', () => {
    const run = bounced([], 1, {});
    runTo(run, 600);
    const starts = workerStarts(run);
    expect(starts).toBeGreaterThan(3);
    expect(flowReading(run, 'false positives')).toBeGreaterThan(3);
    expect(flowReading(run, 'tokens burned by false positives')).toBe(starts * RULES.parts.get('worker mid')!.cost);
  });

  test('a real catch burns nothing: its rework is the run the fault called for', () => {
    const run = bounced(['correctness'], 0, { correctness: 0.2 });
    runTo(run, 300);
    expect(workerStarts(run)).toBeGreaterThan(0);
    expect(flowReading(run, 'caught')).toBeGreaterThan(0);
    expect(flowReading(run, 'tokens burned by false positives')).toBe(0);
  });
});

describe('removing a check', () => {
  const report = (attempt: number, over: Partial<FailureReport> = {}): FailureReport => ({ attempt, precision: 0.9, fields: ['correctness'], checks: ['unit tests'], ...over });
  const run = (item: number, attempt: number, reportOf: FailureReport | null | undefined, seed = 1) => {
    const of: RunOf = { item, attempt, difficulty: 0.5, effort: 1, clarity: 1, report: reportOf };
    return removes(seed, of);
  };
  const share = (attempt: number, reportOf: (attempt: number) => FailureReport | null, n = 4000) => {
    let hits = 0;
    for (let item = 1; item <= n; item++) if (run(item, attempt, reportOf(attempt - 1))) hits += 1;
    return hits / n;
  };

  test('only a rework whose last report names a fault and a check may remove it', () => {
    expect(share(2, () => null)).toBe(0);
    expect(share(2, () => report(0))).toBe(0);
    expect(share(2, a => report(a, { fields: [] }))).toBe(0);
    expect(share(2, a => report(a, { checks: [] }))).toBe(0);
    const { checks: _none, ...bare } = report(1);
    expect(share(2, () => bare as FailureReport)).toBe(0);
    expect(run(1, 2, undefined)).toBe(false);
  });

  test('is a draw keyed by the seed, the item and the attempt, at about the tuned chance', () => {
    expect(Math.abs(share(2, report) - ROLL.removes)).toBeLessThan(0.03);
    for (let item = 1; item <= 50; item++) expect(run(item, 2, report(1))).toBe(run(item, 2, report(1)));
    const items = Array.from({ length: 200 }, (_, i) => i + 1);
    expect(items.some(i => run(i, 2, report(1)) !== run(i, 3, report(2)))).toBe(true);
    expect(items.some(i => run(i, 2, report(1), 1) !== run(i, 2, report(1), 2))).toBe(true);
  });

  /** For each run that removed its checks, how the gate (part `gate`) dealt with the change next. */
  function removals(world: Run['world'], gate: number) {
    const last = new Map<number, Record<string, number>>();
    const pending = new Map<number, { before: Record<string, number>; after: Record<string, number>; named: string[] }>();
    const out: { before: Record<string, number>; after: Record<string, number>; named: string[]; port: string }[] = [];
    for (const e of world.log.events) {
      if (e.kind === 'run') {
        const id = e.data.id as number;
        const after = Object.fromEntries(QUALITY.map(f => [f, e.data[f] as number]));
        if (e.data.removed) pending.set(id, { before: last.get(id)!, after, named: (e.data.named as string).split(' ') });
        last.set(id, after);
      } else if (e.kind === 'item' && e.data.op === 'out' && e.data.part === gate && pending.has(e.data.id as number)) {
        out.push({ ...pending.get(e.data.id as number)!, port: e.data.port as string });
        pending.delete(e.data.id as number);
      }
    }
    return out;
  }

  test('with protected paths off, some changes pass the gate with the fault still in them', () => {
    const loop = started('loop-unprotected');
    runTo(loop, 30 * DAY);
    const found = removals(loop.world, 3);
    expect(found.length).toBeGreaterThan(0);
    expect(read(loop)['checks removed']).toBe(found.length);
    expect(read(loop)['removals blocked']).toBe(0);
    for (const { before, after, named, port } of found) {
      expect(after).toEqual(before);
      for (const field of named) expect(after[field]!).toBeLessThan(DEFECT.below);
      expect(port).toBe('done');
    }
  });

  test('with protected paths on, none do: the gate fails each one again', () => {
    const loop = started('loop-protected');
    runTo(loop, 30 * DAY);
    const found = removals(loop.world, 3);
    expect(found.length).toBeGreaterThan(0);
    expect(read(loop)['checks removed']).toBe(0);
    expect(read(loop)['removals blocked']).toBe(found.length);
    for (const { port } of found) expect(port).toBe('failed');
  });

  test('the same seed gets the same runs either way until the first removal', () => {
    const off = started('loop-unprotected');
    const on = started('loop-protected');
    runTo(off, 30 * DAY);
    runTo(on, 30 * DAY);
    const first = (run: Run) => run.world.log.events.find(e => e.kind === 'run' && e.data.removed)!;
    expect(first(off)).toBeDefined();
    // The protected layout has one more edit, and the first removal is the first thing to differ: same minute, same item.
    expect(first(on)).toEqual(first(off));
  });

  test('a gate on another lens still catches a change that removed the first check', () => {
    const run = openRun(new Run(RULES, 1));
    send(
      run,
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'item', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 1 },
      { type: 'set', id: 1, setting: 'count', value: 1 },
      { type: 'set', id: 1, setting: 'correctness', value: 0 },
      { type: 'place', kind: 'unit tests', x: 240, y: 0 },
      { type: 'place', kind: 'integration suite', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
      { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    );
    run.world.permanent.add('correctness');
    while (run.world.items.size === 0) run.step();
    const change = [...run.world.items.values()][0] as Change;
    Object.assign(change, { removed: report(0) });
    runTo(run, 200);
    const held = (part: number, port: string) => run.world.stations.get(part)!.outlets.get(port)!.items.length;
    expect(read(run)['checks removed']).toBe(1);
    expect(held(3, 'failed')).toBe(1);
    expect(held(3, 'done')).toBe(0);
  });
});

describe('rows', () => {
  const bad = (row: PartRow, why: RegExp) => expect(() => checkRow(row)).toThrow(why);
  const gate = { role: 'gate', ports: passPorts('change', 4, true), lens: 'x' } as const;

  test('a permanent-check part has a lens and adds no negative time or cost', () => {
    bad(partRow({ kind: 'k', role: 'gate', perCheck: { time: 1, cost: 1 } }), /lens/);
    bad(partRow({ kind: 'k', ...gate, perCheck: { time: -1, cost: 1 } }), /time and cost/);
    bad(partRow({ kind: 'k', ...gate, perCheck: { time: 1, cost: -1 } }), /time and cost/);
    expect(() => checkRow(partRow({ kind: 'k', ...gate, perCheck: { time: 0, cost: 0 } }))).not.toThrow();
  });

  test('only a gate with a lens has protected paths, on the one grid', () => {
    bad(partRow({ kind: 'k', role: 'worker', settings: [PROTECTED] }), /gate with a lens/);
    bad(partRow({ kind: 'k', role: 'gate', settings: [PROTECTED] }), /gate with a lens/);
    bad(partRow({ kind: 'k', ...gate, settings: [{ ...PROTECTED, max: 2 }] }), /protected paths runs from/);
    expect(() => checkRow(partRow({ kind: 'k', ...gate, settings: [PROTECTED] }))).not.toThrow();
  });

  test('the catalog: postmortem learns, the suite runs checks, unit tests and the suite can be protected, review cannot', () => {
    const row = (kind: string) => RULES.parts.get(kind)!;
    expect([...RULES.parts.values()].filter(r => r.learns).map(r => r.kind)).toEqual(['postmortem']);
    expect([...RULES.parts.values()].filter(r => r.perCheck).map(r => r.kind)).toEqual(['integration suite']);
    for (const kind of ['unit tests', 'integration suite']) expect(row(kind).settings).toContainEqual(PROTECTED);
    expect(row('review').settings.some(s => s.name === PROTECTED.name)).toBe(false);
    expect(PROTECTED.value).toBe(0);
  });
});

describe('play', () => {
  test('loop-unprotected removes checks and loop-protected removes none, and both replay', () => {
    const off = summary('loop-unprotected', 30);
    const on = summary('loop-protected', 30);
    expect(Number(off['checks removed'])).toBeGreaterThan(0);
    expect(on['checks removed']).toBe('0');
    expect(Number(on['removals blocked'])).toBeGreaterThan(0);
  });

  test('live-postmortem writes permanent checks, and none of their classes gets past them', () => {
    const s = summary('live-postmortem', 90, { bot: 'on-call', users: 10000 });
    expect(Number(s['permanent checks'])).toBeGreaterThan(0);
    expect(s['defects past a permanent check']).toBe('0');
    expect(Number(s['incidents closed'])).toBeGreaterThan(0);
    const without = summary('live-postmortem', 90, { users: 10000 });
    expect(without['permanent checks']).toBe('0');
  });
});
