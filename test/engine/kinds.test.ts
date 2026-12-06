import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { fireChance } from '../../src/engine/incident';
import type { Command } from '../../src/engine/input';
import { KINDS, type Change, type Request, type Ticket } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { FACTS, meets } from '../../src/engine/route';
import { MIX } from '../../src/engine/tracker';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  expect(run.submit(act(name, args))).toBe(true);
  do run.step();
  while (!idle(run));
}

function stepTo(run: Run, minute: number): void {
  while (run.world.t < minute && run.world.ended === null) run.step();
}

const items = <T extends { type: string }>(run: Run, type: T['type']): T[] => [...run.world.items.values()].filter((i): i is never => i.type === type) as unknown as T[];
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const line = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);

describe('the kind a ticket carries', () => {
  test('a ticket the player writes is a feature unless the act names another kind, and a bad kind refuses the act', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'write ticket');
    doAct(run, 'write ticket', { kind: 'reliability' });
    expect(items<Ticket>(run, 'ticket').map(t => t.kind)).toEqual(['feature', 'reliability']);
    expect(run.submit(act('write ticket', { kind: 'chore' }))).toBe(false);
    expect(items<Ticket>(run, 'ticket')).toHaveLength(2);
  });

  test('a ticket made from a request is of the request\'s kind, whatever the act says', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'add idea', { kind: 'bug' });
    const request = items<Request>(run, 'request')[0]!;
    expect(request.kind).toBe('bug');
    doAct(run, 'write ticket', { item: request.id, kind: 'debt' });
    expect(run.world.items.get(request.id)).toMatchObject({ type: 'ticket', kind: 'bug' });
  });

  test('a worker\'s change keeps the kind of its ticket, and a fixture says its own', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'count', value: 1 },
      { type: 'set', id: 1, setting: 'every', value: 5 },
      { type: 'set', id: 1, setting: 'kind', value: KINDS.indexOf('debt') },
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    ]);
    stepTo(run, 200);
    expect(items<Change>(run, 'change').map(c => c.kind)).toEqual(['debt']);
  });
});

describe('a wire condition on kind', () => {
  const ticket = (kind: Ticket['kind']): Ticket => ({ id: 4, type: 'ticket', difficulty: 0.5, size: 'small', clarity: 1, kind });

  test('splits the work by where its kind falls in the list of kinds, and a release has none', () => {
    expect(KINDS.map(kind => FACTS.kind!(ticket(kind)))).toEqual([0, 1, 2, 3]);
    expect(FACTS.kind!({ id: 1, type: 'release', changes: [] })).toBe(-1);
    const fixes = { fact: 'kind', test: 'at least', value: KINDS.indexOf('bug') } as const;
    expect(KINDS.filter(kind => meets(ticket(kind), fixes))).toEqual(['bug', 'debt', 'reliability']);
    expect(meets(ticket('feature'), { fact: 'kind', test: 'below', value: 1 })).toBe(true);
  });

  test('a fixture\'s output sends each kind down its own wire', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'fixture', x: 0, y: 0 },
      { type: 'set', id: 1, setting: 'count', value: 2 },
      { type: 'set', id: 1, setting: 'every', value: 5 },
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'place', kind: 'worker mid', x: 240, y: 240 },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
      { type: 'wire', from: 1, fromPort: 'tickets', to: 3, toPort: 'tickets' },
      { type: 'rule', id: 1, port: 'tickets', rule: 'by condition' },
      { type: 'condition', id: 1, condition: { fact: 'kind', test: 'below', value: 1 } },
      { type: 'condition', id: 2, condition: { fact: 'kind', test: 'at least', value: 1 } },
    ]);
    stepTo(run, 6);
    submit(run, [{ type: 'set', id: 1, setting: 'kind', value: KINDS.indexOf('bug') }]);
    stepTo(run, 200);
    const started = run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'started');
    expect(started.map(e => [e.data.part, (run.world.items.get(e.data.id as number) as Change).kind])).toEqual([[2, 'feature'], [3, 'bug']]);
  });
});

describe('what a kind does when it ships', () => {
  // One merged change in each release: the fixtures make theirs on different days, so the releases go live one after the other.
  function shipped(kinds: readonly (readonly [string, number])[]): Run {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'deck', dealt: false },
      { type: 'place', kind: 'deploy', x: 240, y: 0 },
      { type: 'set', id: 1, setting: 'fires', value: 1 },
      { type: 'place', kind: 'production', x: 480, y: 0 },
      { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    ]);
    for (const [kind, quality] of kinds) {
      const id = run.world.nextPartId;
      const set = (setting: string, value: number): Command => ({ type: 'set', id, setting, value });
      submit(run, [
        { type: 'place', kind: 'fixture', x: 0, y: id * 160 },
        set('item', 1),
        set('count', 1),
        set('every', kind === 'bug' || kind === 'feature-later' ? 1440 : 10),
        set('merged', 1),
        ...(kind === 'feature' || kind === 'feature-later' ? [] : [set('kind', KINDS.indexOf(kind as (typeof KINDS)[number]))]),
        ...(quality === 1 ? [] : [set('correctness', quality)]),
        { type: 'wire', from: id, fromPort: 'changes', to: 1, toPort: 'in' },
      ]);
    }
    stepTo(run, 2 * DAY);
    return run;
  }

  test('a bug change removes a latent defect; a feature change that follows it removes none', () => {
    const carrying = shipped([['feature', 0]]);
    expect(carrying.world.production.latent.size).toBe(1);
    expect(shipped([['feature', 0], ['feature-later', 1]]).world.production.latent.size).toBe(1);
    const fixed = shipped([['feature', 0], ['bug', 1]]);
    expect(fixed.world.production.latent.size).toBe(0);
    expect(read(fixed)['work by kind']).toBe('feature 1, bug 1, debt 0, reliability 0');
  });

  test('a bug change that ships with nothing latent changes nothing', () => {
    const run = shipped([['bug', 1]]);
    expect(run.world.production.latent.size).toBe(0);
    expect(run.world.production.features).toBe(1);
  });

  test('a bug change is not a feature of the product, and a feature is', () => {
    expect(read(shipped([['bug', 1]])).features).toBe(0);
    expect(read(shipped([['feature', 1]])).features).toBe(1);
  });

  test('each reliability change lowers the chance that a defect fires', () => {
    const run = shipped([['reliability', 1], ['reliability', 1]]);
    expect(run.world.production.reliability).toBe(2);
    const defect = { field: 'correctness', size: 1 } as const;
    const chance = (reliable: number) => fireChance(1000, 5, defect, reliable);
    expect(chance(0)).toBe(fireChance(1000, 5, defect));
    expect(chance(1)).toBeLessThan(chance(0));
    expect(chance(2)).toBeLessThan(chance(1));
    expect(chance(2)).toBeGreaterThan(0);
  });
});

describe('the bug request a closed incident files', () => {
  test('one for each incident that closes, but none for an outside event', () => {
    const layout = LAYOUTS.find(l => l.name === 'all-features')!;
    const run = openRun(new Run(RULES, 3));
    for (const command of layout.inputs) expect(run.submit(command)).toBe(true);
    submit(run, [{ type: 'traffic', users: 2000 }]);
    stepTo(run, 90 * DAY);
    const closed = run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'closed');
    const ours = closed.filter(e => e.data.outside === undefined);
    expect(ours.length).toBeGreaterThan(0);
    const filed = items<Request>(run, 'request').filter(r => r.source === 'incident');
    expect(filed).toHaveLength(ours.length);
    expect(filed.every(r => r.kind === 'bug' && !r.injected)).toBe(true);
  });
});

describe('a worker\'s mix', () => {
  /** Writes the tickets in order, then places a worker that pulls them itself under `mix`, and says the kinds it took in the order it took them. */
  function took(kinds: readonly string[], mix: number, hours = 24): string[] {
    const run = openRun(new Run(RULES, 1));
    for (const kind of kinds) doAct(run, 'write ticket', { kind });
    submit(run, [
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'place', kind: 'tracker connector', x: 480, y: 0 },
      { type: 'wire', from: 2, fromPort: 'tools', to: 1, toPort: 'tools' },
      ...(mix === MIX.value ? [] : [{ type: 'set' as const, id: 1, setting: 'mix', value: mix }]),
    ]);
    stepTo(run, run.world.t + hours * 60);
    return run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'taken').map(e => e.data.kind as string);
  }
  const order = (...kinds: string[]) => kinds.flatMap(kind => [kind, kind, kind]);
  const mixOf = (name: string) => MIX.options!.indexOf(name);

  test('starts as it comes: the oldest ticket first, whatever its kind', () => {
    expect(MIX.options![MIX.value]).toBe('as it comes');
    expect(took(['reliability', 'bug', 'feature', 'debt'], mixOf('as it comes'))).toEqual(['reliability', 'bug', 'feature', 'debt']);
  });

  test('features only leaves every other kind in the backlog', () => {
    expect(took(order('bug', 'reliability', 'feature'), mixOf('features only'))).toEqual(['feature', 'feature', 'feature']);
  });

  test('even takes each kind that is ready in turn', () => {
    expect(took(order('feature', 'bug', 'reliability'), mixOf('even'))).toEqual(['feature', 'bug', 'reliability', 'feature', 'bug', 'reliability', 'feature', 'bug', 'reliability']);
  });

  test('a kind with nothing ready gives its turns to the others', () => {
    expect(took(order('feature', 'debt'), mixOf('even'))).toEqual(['feature', 'debt', 'feature', 'debt', 'feature', 'debt']);
  });

  test('mostly fixes takes bugs and reliability work three times as often as features and debt', () => {
    const six = took([...order('feature', 'bug'), ...order('feature', 'bug')], mixOf('mostly fixes'), 7).slice(0, 8);
    expect(six.filter(kind => kind === 'bug')).toHaveLength(6);
    expect(six.filter(kind => kind === 'feature')).toHaveLength(2);
  });
});

describe('the layouts', () => {
  const idleBot = BOTS.find(b => b.name === 'idle')!;
  const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;

  test('mixed-work has fewer incidents than all-features, and counts four kinds of work', () => {
    const all = play(RULES, { layout: layout('all-features'), bot: idleBot, days: 180, seed: 1, users: 2000 });
    const mixed = play(RULES, { layout: layout('mixed-work'), bot: idleBot, days: 180, seed: 1, users: 2000 });
    expect(all.replayMatches && mixed.replayMatches).toBe(true);
    expect(Number(line(mixed.lines, 'incidents'))).toBeLessThan(Number(line(all.lines, 'incidents')));
    expect(line(all.lines, 'work by kind')).toMatch(/^feature [1-9]\d*, bug 0, debt 0, reliability 0$/);
    expect(line(mixed.lines, 'work by kind')).toMatch(/^feature [1-9]\d*, bug [1-9]\d*, debt [1-9]\d*, reliability [1-9]\d*$/);
  });
});
