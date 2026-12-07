import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { BACKLOG, followUp, followUpKind, judges, NOTICES, notices } from '../../src/engine/backlog';
import { held } from '../../src/engine/held';
import type { Command } from '../../src/engine/input';
import { BUG, DEBT, QUALITY, type Request } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { writing } from '../../src/engine/tracker';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const line = (lines: readonly string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
const access = (value: number): Command => ({ type: 'set', id: 8, setting: 'access', value });

/** A run of a layout with 5,000 users pinned, to the end of `days`; `extra` commands go in after the layout's own. */
function ran(name: string, days: number, extra: readonly Command[] = []): Run {
  const run = new Run(RULES, 1);
  for (const command of [...layout(name).inputs, ...extra, { type: 'traffic', users: 5000 } as const]) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

/** The share of the requests waiting in the backlog that repeat an earlier one. */
function duplicateShare(run: Run): number {
  const waiting = [...held(run.world)].map(id => run.world.items.get(id)).filter((item): item is Request => item?.type === 'request');
  return waiting.filter(r => r.repeats !== undefined).length / waiting.length;
}

// Each is a 60-day run: the token tank is dry by then, and nothing after it changes the counts.
const write = ran('backlog-write', 60);
const guarded = ran('backlog-write-guarded', 60);
const pull = ran('backlog-pull', 60);

describe('write access', () => {
  test('is read off the tools input: only the top level of the connector sends it', () => {
    // The layout's connector reads; a setting that is already its value is no change.
    const level = (value: number) => writing(ran('backlog-pull', 1, value === 0 ? [] : [access(value)]).world.stations.get(3)!);
    expect([level(0), level(1), level(2)]).toEqual([false, false, true]);
  });

  test('read and comment access change nothing in the backlog', () => {
    for (const value of [0, 1]) {
      const run = ran('backlog-pull', 30, value === 0 ? [] : [access(value)]);
      expect(events(run, 'backlog')).toHaveLength(0);
      expect(read(run)['filed by agents']).toBe(0);
    }
  });

  test('a worker with a connector set to read leaves the backlog alone, with the layout as it is', () => {
    expect(events(pull, 'backlog')).toHaveLength(0);
  });
});

describe('what a writer does', () => {
  test('marks every change that went live done, once', () => {
    const done = events(write, 'backlog', 'done').map(e => e.data.id);
    expect(done.length).toBeGreaterThan(0);
    expect(new Set(done).size).toBe(done.length);
    expect(read(write)['marked done by agents']).toBe(done.length);
  });

  test('files a bug or debt follow-up for a defect it noticed, clear and never injected, sourced from its own part', () => {
    const filed = events(write, 'backlog', 'filed');
    expect(filed.length).toBeGreaterThan(0);
    expect(read(write)['filed by agents']).toBe(filed.length);
    const arrived = events(write, 'request', 'arrived');
    for (const e of filed) {
      expect(['bug', 'debt']).toContain(e.data.kind as string);
      expect(e.data.kind).toBe(e.data.field === 'maintainability' ? 'debt' : 'bug');
      const request = arrived.find(a => a.data.id === e.data.id)!;
      expect(request.data).toMatchObject({ source: 'worker mid', kind: e.data.kind, clarity: 1, injected: false, repeats: 0 });
    }
    expect(filed.some(e => e.data.kind === 'debt')).toBe(true);
    expect(filed.some(e => e.data.kind === 'bug')).toBe(true);
  });

  test('files its follow-ups only for the defects a change really had', () => {
    const run = write;
    const defects = (change: number) => {
      const started = events(run, 'run').filter(e => e.data.id === change).at(-1)!;
      return QUALITY.filter(field => (started.data[field] as number) < 0.5);
    };
    // A change that waits loses correctness to rot, so only the other fields are as the run left them.
    for (const e of events(run, 'backlog', 'filed')) if (e.data.field !== 'correctness') expect(defects(e.data.change as number)).toContain(e.data.field as never);
  });

  test('files follow-ups that ship', () => {
    const shipped = read(write)['follow-ups shipped'] as number;
    expect(shipped).toBeGreaterThan(0);
    const filed = new Set(events(write, 'backlog', 'filed').map(e => e.data.id));
    expect(events(write, 'item', 'merged').filter(e => filed.has(e.data.id)).length).toBeGreaterThanOrEqual(shipped);
  });

  test('closes duplicates, and a good request now and then, and shrinks the share of duplicates in the backlog', () => {
    const closed = events(write, 'backlog', 'closed').filter(e => e.data.by === 'agent');
    const right = closed.filter(e => e.data.duplicate === true);
    const wrong = closed.filter(e => e.data.duplicate === false);
    expect(right.length).toBeGreaterThan(0);
    expect(wrong.length).toBeGreaterThan(0);
    expect(read(write)).toMatchObject({ 'duplicates closed by agents': right.length, 'closed wrongly': wrong.length });
    // What the log says it was is what the request was, and it is gone.
    const arrived = events(write, 'request', 'arrived');
    for (const e of closed) {
      const request = arrived.find(a => a.data.id === e.data.id)!;
      expect((request.data.repeats as number) > 0).toBe(e.data.duplicate as boolean);
      expect(write.world.items.has(e.data.id as number)).toBe(false);
    }
    expect(right.length).toBeGreaterThan(wrong.length);
    expect(duplicateShare(write)).toBeLessThan(duplicateShare(pull));
  });

  test('judges at the seeded rates, the same way every time', () => {
    let right = 0;
    let wrong = 0;
    for (let id = 1; id <= 4000; id++) {
      expect(judges(1, id, true)).toBe(judges(1, id, true));
      if (judges(1, id, true)) right += 1;
      if (judges(1, id, false)) wrong += 1;
    }
    expect(right / 4000).toBeGreaterThan(BACKLOG.detects - 0.05);
    expect(right / 4000).toBeLessThan(BACKLOG.detects + 0.05);
    expect(wrong / 4000).toBeLessThan(BACKLOG.wrongly + 0.02);
    expect(wrong).toBeGreaterThan(0);
  });

  test('a better tier notices more of its own defects', () => {
    const rate = (tier: string) => {
      let seen = 0;
      for (let change = 1; change <= 2000; change++) if (notices(1, change, 'fit', tier)) seen += 1;
      return seen / 2000;
    };
    expect(rate('cheap')).toBeLessThan(rate('mid'));
    expect(rate('mid')).toBeLessThan(rate('top'));
    expect(Math.abs(rate('mid') - NOTICES.mid!)).toBeLessThan(0.05);
  });

  test('a debt defect files as debt, any other as a bug, and a follow-up is a clear request nobody injected', () => {
    expect(followUpKind('maintainability')).toBe(DEBT);
    for (const field of QUALITY.filter(f => f !== 'maintainability')) expect(followUpKind(field)).toBe(BUG);
    const { spec } = followUp(write.world, 99, BUG, 'worker mid');
    expect(spec).toMatchObject({ kind: BUG, source: 'worker mid', clarity: 1, bug: true, injected: false });
    expect(followUp(write.world, 99, DEBT, 'worker mid').spec.bug).toBe(false);
  });
});

describe('an injection with write access', () => {
  const edits = (run: Run) => read(run)['backlog edits by injection'] as number;

  test('edits the backlog: it closes some items and changes others', () => {
    const made = events(write, 'backlog').filter(e => e.data.by === 'injection');
    expect(made.length).toBe(edits(write));
    expect(made.some(e => e.data.op === 'closed')).toBe(true);
    expect(made.some(e => e.data.op === 'changed')).toBe(true);
    for (const e of made) {
      const source = write.world.log.events.find(a => a.kind === 'request' && a.data.op === 'arrived' && a.data.id === e.data.source)!;
      expect(source.data.injected).toBe(true);
    }
  });

  test('makes no more edits than the injected items a writer took allow', () => {
    const takenInjected = events(write, 'item', 'taken').filter(e => write.world.log.events.some(a => a.kind === 'request' && a.data.op === 'arrived' && a.data.id === e.data.id && a.data.injected === true));
    expect(takenInjected.length).toBeGreaterThan(0);
    expect(edits(write)).toBeLessThanOrEqual(takenInjected.length * BACKLOG.edits);
  });

  test('does less behind a guardrail, which turns the request away before any worker can take it', () => {
    expect(edits(write)).toBeGreaterThan(0);
    expect(edits(guarded)).toBeLessThan(edits(write));
    const turned = new Set(events(guarded, 'item', 'screened').map(e => e.data.id));
    expect(turned.size).toBeGreaterThan(0);
    for (const e of events(guarded, 'item', 'taken')) expect(turned.has(e.data.id)).toBe(false);
  });

  test('with a writer that only reads, a guardrail still keeps its rejects from being taken', () => {
    const run = ran('backlog-write-guarded', 30, [access(0)]);
    const turned = new Set(events(run, 'item', 'screened').map(e => e.data.id));
    expect(turned.size).toBeGreaterThan(0);
    for (const e of events(run, 'item', 'taken')) expect(turned.has(e.data.id)).toBe(false);
  });

  test('does nothing while a sandbox is placed', () => {
    const run = ran('backlog-write', 60, [{ type: 'place', kind: 'sandbox', x: 480, y: 400 }]);
    expect(edits(run)).toBe(0);
    // The writer is otherwise as busy as before.
    expect(read(run)['filed by agents']).toBeGreaterThan(0);
  });
});

describe('the layouts', () => {
  const idle = BOTS.find(b => b.name === 'idle')!;

  test('backlog-write is backlog-pull with write access, and the guarded one adds a guardrail', () => {
    const inputs = (name: string) => JSON.stringify(layout(name).inputs);
    expect(inputs('backlog-write')).toBe(JSON.stringify([...layout('backlog-pull').inputs, access(2)]));
    const extra = layout('backlog-write-guarded').inputs.slice(layout('backlog-write').inputs.length);
    expect(extra.map(c => (c.type === 'place' ? c.kind : c.type))).toEqual(['guardrail', 'wire']);
  });

  test('backlog-write: filed by agents, duplicates closed by agents and backlog edits by injection above 0; guarded edits fewer', () => {
    const lines = (name: string) => {
      const out = play(RULES, { layout: layout(name), bot: idle, days: 90, seed: 1, users: 5000 });
      expect(out.replayMatches).toBe(true);
      return out.lines;
    };
    const plain = lines('backlog-write');
    for (const key of ['filed by agents', 'duplicates closed by agents', 'backlog edits by injection']) expect(line(plain, key)).toBeGreaterThan(0);
    expect(line(plain, 'closed wrongly')).toBeGreaterThan(0);
    expect(line(lines('backlog-write-guarded'), 'backlog edits by injection')).toBeLessThan(line(plain, 'backlog edits by injection'));
  }, 120000);
});
