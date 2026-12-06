import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Request } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { play } from '../../src/engine/play';
import { backlogReadings, itemReadings, offerReadings, readings, seenReadings, waitingReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const bot = (name: string) => BOTS.find(b => b.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

/** A run of the collector layout with `users` pinned, to the end of `days`. */
function collected(users: number, days: number, seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const command of layout('collector').inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users })).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

function doAct(run: Run, name: string, args: Record<string, number | string> = {}): void {
  expect(run.submit(act(name, args))).toBe(true);
  do run.step();
  while (!idle(run));
}

const requestsOf = (run: Run): Request[] => [...run.world.items.values()].filter((item): item is Request => item.type === 'request');

describe('the feedback collector', () => {
  test('with users it fills the backlog, and some of it repeats an earlier request', () => {
    const run = collected(1000, 30);
    const found = read(run);
    expect(found.requests).toBeGreaterThan(0);
    expect(found.backlog).toBe(found.requests as number);
    expect(found.duplicates).toBeGreaterThan(0);
    expect(found['loud requests']).toBeGreaterThan(0);
    expect(found['bugs filed as requests']).toBeGreaterThan(0);
  });

  test('with no users it files nothing, and more users file more', () => {
    expect(read(collected(0, 30)).requests).toBe(0);
    expect(read(collected(0, 30)).backlog).toBe(0);
    expect(read(collected(5000, 30)).requests as number).toBeGreaterThan(read(collected(1000, 30)).requests as number);
  });

  test('a repeat names an earlier request and carries its need and worth; a loud one is wanted more than it is worth; a bug answers no need', () => {
    const all = requestsOf(collected(1000, 30));
    const byId = new Map(all.map(r => [r.id, r]));
    const repeats = all.filter(r => r.repeats !== undefined);
    expect(repeats.length).toBeGreaterThan(0);
    for (const r of repeats) {
      const of = byId.get(r.repeats!)!;
      expect(of.repeats).toBeUndefined();
      expect(of.id).toBeLessThan(r.id);
      expect([r.need, r.value, r.kind]).toEqual([of.need, of.value, of.kind]);
    }
    const loud = all.filter(r => r.repeats === undefined && r.wanted - r.value > 0.25);
    expect(loud.length).toBeGreaterThan(0);
    const bugs = all.filter(r => r.bug && r.repeats === undefined);
    expect(bugs.length).toBeGreaterThan(0);
    for (const r of bugs) expect([r.need, r.kind, r.source]).toEqual([undefined, 'feature', 'feedback collector']);
    for (const r of all) {
      expect(r.injected).toBe(false);
      expect(r.wanted).toBeGreaterThanOrEqual(0);
      expect(r.wanted).toBeLessThanOrEqual(1);
    }
  });

  test('it costs rent, and a collector with no users still costs it', () => {
    expect(read(collected(0, 30)).rent).toBeGreaterThan(0);
  });

  test('the same seed files the same requests, another seed others', () => {
    const shape = (run: Run) => requestsOf(run).map(r => [r.id, r.wanted, r.value, r.need, r.repeats]);
    expect(shape(collected(1000, 10))).toEqual(shape(collected(1000, 10)));
    expect(shape(collected(1000, 10, 2))).not.toEqual(shape(collected(1000, 10)));
  });

  test('the headless run prints the lines and replays', () => {
    const { lines, replayMatches } = play(RULES, { layout: layout('collector'), bot: bot('idle'), days: 30, seed: 1, users: 1000 });
    expect(replayMatches).toBe(true);
    const value = (key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));
    expect(value('requests')).toBeGreaterThan(0);
    expect(value('duplicates')).toBeGreaterThan(0);
    const none = play(RULES, { layout: layout('collector'), bot: bot('idle'), days: 30, seed: 1, users: 0 });
    expect(none.lines).toContain('requests: 0');
  });
});

describe('what a player may see of a request', () => {
  test('the backlog and an item reading give kind, source, wanted and the day, and no hidden field', () => {
    const run = collected(1000, 5);
    const list = backlogReadings(run.world);
    expect(list).toHaveLength(read(run).backlog as number);
    for (const entry of list) expect(Object.keys(entry).sort()).toEqual(['arrived', 'id', 'kind', 'source', 'waited', 'wanted']);
    const first = list[0]!;
    expect(first.source).toBe('feedback collector');
    expect(first.waited).toBe(5 - first.arrived);
    const item = itemReadings(run.world, first.id);
    expect(item.map(r => r.key)).toEqual(['type', 'number', 'place', 'part', 'port', 'kind', 'source', 'wanted', 'arrived']);
    expect(item.find(r => r.key === 'place')!.value).toBe('held');
  });

  test('the backlog count is always seen; the totals of duplicates, loud ones and bugs never are', () => {
    const run = collected(1000, 30);
    const seen = seenReadings(run.world).map(r => r.key);
    expect(seen).toContain('backlog');
    for (const hidden of ['duplicates', 'loud requests', 'bugs filed as requests', 'requests']) expect(seen).not.toContain(hidden);
  });

  test('requests wait for the player like any held thing', () => {
    const run = collected(1000, 5);
    const rows = waitingReadings(run.world).filter(row => row.what === 'request');
    expect(rows.flatMap(row => row.ids)).toHaveLength(read(run).backlog as number);
  });
});

describe('add idea and write ticket', () => {
  test('add idea puts the player’s own request on the desk, wanted by nobody, never injected', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'add idea', { need: 2, kind: 'debt' });
    const request = requestsOf(run)[0]!;
    expect(run.world.hand.desk).toEqual([request.id]);
    expect([request.kind, request.source, request.wanted, request.need, request.injected]).toEqual(['debt', 'hand', 0, 2, false]);
    expect(request.value).toBeGreaterThan(0);
    expect(read(run).backlog).toBe(1);
    expect(read(run).requests).toBe(1);
    expect(read(run).duplicates).toBe(0);
    expect(backlogReadings(run.world).map(r => [r.kind, r.source, r.wanted])).toEqual([['debt', 'hand', 0]]);
  });

  test('add idea without arguments is a feature, and a kind or a need that does not exist refuses it', () => {
    const run = openRun(new Run(RULES, 1));
    doAct(run, 'add idea');
    expect(requestsOf(run)[0]!.kind).toBe('feature');
    expect(requestsOf(run)[0]!.need).toBeUndefined();
    expect(run.submit(act('add idea', { kind: 'chore' }))).toBe(false);
    expect(run.submit(act('add idea', { need: 99 }))).toBe(false);
  });

  test('write ticket turns a held request into a ticket that keeps its number and its need, and the backlog shrinks', () => {
    const run = collected(1000, 5);
    const request = backlogReadings(run.world).find(r => (run.world.items.get(r.id) as Request).need !== undefined)!;
    const need = (run.world.items.get(request.id) as Request).need;
    doAct(run, 'write ticket', { item: request.id });
    const ticket = run.world.items.get(request.id)!;
    expect(ticket.type).toBe('ticket');
    expect(ticket.type === 'ticket' && ticket.need).toBe(need);
    expect(run.world.hand.desk).toEqual([request.id]);
    expect(backlogReadings(run.world).map(r => r.id)).not.toContain(request.id);
  });

  test('the offers of write ticket name a waiting request first, and a bare ticket when none waits', () => {
    const run = collected(1000, 1);
    const offers = () => offerReadings(run.world, waitingReadings(run.world), null).filter(o => o.act === 'write ticket');
    const first = backlogReadings(run.world)[0]!;
    expect(offers().map(o => o.args)).toEqual([{ item: first.id }]);
    const empty = openRun(new Run(RULES, 1));
    expect(offerReadings(empty.world, waitingReadings(empty.world), null).filter(o => o.act === 'write ticket').map(o => o.args)).toEqual([{}]);
  });

  test('write ticket with no request is as it was, and refuses a ticket, an unheld item and a made-up need', () => {
    const run = collected(1000, 1);
    doAct(run, 'write ticket', { need: 1 });
    const ticket = [...run.world.items.values()].find(item => item.type === 'ticket')!;
    expect(ticket.type === 'ticket' && ticket.need).toBe(1);
    expect(run.submit(act('write ticket', { item: ticket.id }))).toBe(false);
    expect(run.submit(act('write ticket', { item: 999999 }))).toBe(false);
    expect(run.submit(act('write ticket', { need: 99 }))).toBe(false);
  });

  test('a request output cannot be wired to a worker’s tickets', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit({ type: 'place', kind: 'feedback collector', x: 0, y: 0 })).toBe(true);
    expect(run.submit({ type: 'place', kind: 'worker mid', x: 240, y: 0 })).toBe(true);
    expect(run.submit({ type: 'wire', from: 1, fromPort: 'requests', to: 2, toPort: 'tickets' })).toBe(false);
  });
});
