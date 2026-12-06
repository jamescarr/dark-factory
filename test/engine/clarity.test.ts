import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { FULL_CLARITY, type Request, type Ticket } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { REQUEST } from '../../src/engine/request';
import { roll, terms } from '../../src/engine/roll';
import { Run } from '../../src/engine/run';
import { BOTS } from '../../src/engine/bots';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const row = (kind: string) => RULES.parts.get(kind)!;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));

function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  expect(run.submit(act(name, args))).toBe(true);
  do run.step();
  while (!idle(run));
}

/** A run of `commands` on an open board, with `users` pinned, stepped for `days`. */
function played(commands: readonly Command[], users: number, days: number, seed = 1): Run {
  const run = openRun(new Run(RULES, seed));
  for (const command of commands) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

const COLLECTOR: Command = { type: 'place', kind: 'feedback collector', x: 0, y: 0 };
const requestsOf = (run: Run): Request[] => [...run.world.items.values()].filter((item): item is Request => item.type === 'request');
const ticketsOf = (run: Run): Ticket[] => [...run.world.items.values()].filter((item): item is Ticket => item.type === 'ticket');

describe('the clarity a ticket carries', () => {
  test('a ticket the player writes, from nothing or from their own idea, is fully clear', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'write ticket');
    doAct(run, 'add idea');
    const idea = requestsOf(run)[0]!;
    expect(idea.clarity).toBe(FULL_CLARITY);
    doAct(run, 'write ticket', { item: idea.id });
    expect(ticketsOf(run).map(t => t.clarity)).toEqual([FULL_CLARITY, FULL_CLARITY]);
  });

  test('a ticket made from a collected request is as vague as the request, and requests differ', () => {
    const run = played([COLLECTOR], 1000, 5);
    const all = requestsOf(run);
    const clarities = new Set(all.map(r => r.clarity));
    expect(clarities.size).toBeGreaterThan(5);
    for (const r of all) {
      expect(r.clarity).toBeGreaterThanOrEqual(REQUEST.collectedClarity);
      expect(r.clarity).toBeLessThanOrEqual(REQUEST.collectedClarity + REQUEST.collectedSpan);
    }
    const first = all[0]!;
    doAct(run, 'write ticket', { item: first.id });
    expect(run.world.items.get(first.id)).toMatchObject({ type: 'ticket', clarity: first.clarity });
  });

  test('a layout that feeds work in writes it whole', () => {
    const run = new Run(RULES, 1);
    for (const command of layout('loop').inputs) run.submit(command);
    while (run.world.t < 2 * DAY) run.step();
    const clarities = [...run.world.items.values()].flatMap(item => (item.type === 'ticket' || item.type === 'change' ? [item.clarity] : []));
    expect(clarities.length).toBeGreaterThan(0);
    expect(clarities.every(c => c === FULL_CLARITY)).toBe(true);
  });
});

describe('what caps a run', () => {
  const model = row('worker top').model!;
  const same = { item: 3, attempt: 1, difficulty: 0.2, effort: 1 };
  const highest = (spec: number | undefined, clarity: number) => Math.max(...Object.values(roll(1, model, { ...same, clarity, ...(spec === undefined ? {} : { spec }) })));

  test('no field of a change is above the ticket’s clarity, even with a perfect prompt on a top tier', () => {
    expect(highest(0.3, 1)).toBeLessThanOrEqual(0.3);
    expect(highest(0.3, 1)).toBeGreaterThan(0.2);
  });

  test('the lowest of the ticket’s clarity and the prompt’s is the cap, whichever it is', () => {
    expect(highest(0.6, 0.4)).toBeLessThanOrEqual(0.4);
    expect(highest(0.4, 0.6)).toBeLessThanOrEqual(0.4);
  });

  test('a ticket with nothing left out leaves the dice as they were', () => {
    const fields = (spec: number | undefined) => roll(1, model, { ...same, clarity: 0.8, ...(spec === undefined ? {} : { spec }) });
    expect(fields(1)).toEqual(fields(undefined));
  });

  test('a worker that takes a request runs it as a ticket at the request’s own clarity, and the change keeps it through rework', () => {
    const run = new Run(RULES, 1);
    for (const command of layout('vague-top').inputs) expect(run.submit(command)).toBe(true);
    expect(run.submit({ type: 'traffic', users: 1000 })).toBe(true);
    while (run.world.t < 10 * DAY) run.step();
    const arrived = new Map(events(run, 'request', 'arrived').map(e => [e.data.id as number, e.data.clarity as number]));
    const runs = events(run, 'run');
    expect(runs.length).toBeGreaterThan(0);
    for (const e of runs) expect(e.data.spec).toBe(arrived.get(e.data.id as number)!);
    expect(runs.some(e => (e.data.attempt as number) > 1)).toBe(true);
  });
});

describe('the refine act', () => {
  test('raises a held request to full clarity, slowly, and the ticket written from it is fully clear', () => {
    const run = played([COLLECTOR], 1000, 3);
    const request = requestsOf(run).find(r => r.clarity < FULL_CLARITY)!;
    const before = run.world.t;
    doAct(run, 'refine', { item: request.id });
    expect(run.world.t - before).toBeGreaterThanOrEqual(120);
    expect(run.world.items.get(request.id)).toMatchObject({ type: 'request', clarity: FULL_CLARITY, value: request.value, wanted: request.wanted, need: request.need });
    doAct(run, 'write ticket', { item: request.id });
    expect(run.world.items.get(request.id)).toMatchObject({ type: 'ticket', clarity: FULL_CLARITY });
  });

  test('refuses what is not a held request, and a request that is already clear', () => {
    const run = played([COLLECTOR], 1000, 3);
    const request = requestsOf(run)[0]!;
    expect(run.submit(act('refine', { item: request.id }))).toBe(true);
    do run.step();
    while (!idle(run));
    const refuse = (args: Record<string, number>) => {
      const world = run.world;
      return world.rules.acts.get('refine')!.refuses(world, args);
    };
    expect(refuse({ item: request.id })).toBe(REASONS.requestClear);
    expect(refuse({})).toBe(REASONS.noItemNamed);
    expect(refuse({ item: 9999 })).toBe(REASONS.notHeld);
    doAct(run, 'write ticket', { item: request.id });
    expect(refuse({ item: request.id })).toBe(REASONS.notARequest);
  });
});

describe('the refinement part', () => {
  const wired: Command[] = [COLLECTOR, { type: 'place', kind: 'refinement', x: 240, y: 0 }, { type: 'wire', from: 1, fromPort: 'requests', to: 2, toPort: 'requests' }];

  test('turns requests into tickets with the same number, at the clarity its depth names, or the request’s own when that is more', () => {
    for (const [depth, named] of [[0, 0.6], [1, 0.8], [2, 0.95]] as const) {
      const run = played(depth === 1 ? wired : [...wired, { type: 'set', id: 2, setting: 'depth', value: depth }], 1000, 6);
      const arrived = new Map(events(run, 'request', 'arrived').map(e => [e.data.id as number, e.data.clarity as number]));
      const refined = events(run, 'request', 'refined');
      expect(refined.length).toBeGreaterThan(5);
      for (const e of refined) {
        const own = arrived.get(e.data.id as number)!;
        expect(e.data.clarity).toBe(Math.max(own, named));
        expect(run.world.items.get(e.data.id as number)).toMatchObject({ type: 'ticket', clarity: e.data.clarity });
      }
      expect(readings(run.world).find(r => r.key === 'merged')!.value).toBe(0);
    }
  });

  test('a deeper pass takes longer and bills more, and it rolls no change', () => {
    const [shallow, standard, deep] = [0, 1, 2].map(depth => terms(row('refinement'), depth));
    expect(shallow!.minutes).toBeLessThan(standard!.minutes);
    expect(standard!.minutes).toBeLessThan(deep!.minutes);
    expect(shallow!.tokens).toBeLessThan(standard!.tokens);
    expect(standard!.tokens).toBeLessThan(deep!.tokens);
    const run = played(wired, 1000, 4);
    expect(events(run, 'run')).toHaveLength(0);
    expect(events(run, 'item', 'started').length).toBeGreaterThan(0);
  });

  test('its row is a worker with a model that takes requests and gives tickets, and its clarities rise with depth', () => {
    const refinement = row('refinement');
    expect(() => checkRow(refinement)).not.toThrow();
    expect(() => checkRow(partRow({ ...refinement, refines: { clarity: [0.9, 0.5, 0.95] } }))).toThrow('none lower than the one before');
    expect(() => checkRow(partRow({ ...refinement, refines: { clarity: [0.6, 0.8, 1] } }))).toThrow('above 0 and below 1');
    expect(() => checkRow(partRow({ ...refinement, ports: refinement.ports.map(p => (p.name === 'done' ? { ...p, carries: 'change' as const } : p)) }))).toThrow('sends tickets out of done');
    expect(() => checkRow(partRow({ ...row('worker mid'), settings: row('worker mid').settings.filter(s => s.name !== 'effort') }))).toThrow('has an effort setting');
    expect(() => checkRow(partRow({ ...row('unit tests'), settings: refinement.settings.filter(s => s.name === 'depth') }))).toThrow('only a part that refines has a depth setting');
  });
});

describe('cost per good merge', () => {
  const costOf = (name: string) => {
    const { lines, replayMatches } = play(RULES, { layout: layout(name), bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1, users: 1000 });
    expect(replayMatches).toBe(true);
    return Number(lines.find(l => l.startsWith('cost per good merge: '))!.slice('cost per good merge: '.length));
  };

  test('the top tier on vague tickets costs more for each good merge than the middle tier on refined ones', () => {
    expect(costOf('vague-top')).toBeGreaterThan(costOf('refined-mid'));
  });

  test('says none until a merge has no hidden defect', () => {
    const { lines } = play(RULES, { layout: layout('vague-top'), bot: BOTS.find(b => b.name === 'idle')!, days: 5, seed: 1, users: 0 });
    expect(lines).toContain('cost per good merge: none');
  });
});
