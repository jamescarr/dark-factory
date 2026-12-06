import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import type { Request } from '../../src/engine/item';
import { LAYOUTS } from '../../src/engine/layouts';
import { screen } from '../../src/engine/lens';
import { checkRow, partRow, passPorts } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { backlogReadings, readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

/** A run of a layout with `users` pinned, to the end of `days`; `extra` commands go in after the layout's own. */
function ran(name: string, users: number, days: number, extra: readonly Command[] = [], seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const command of [...layout(name).inputs, ...extra, { type: 'traffic', users } as const]) expect(run.submit(command)).toBe(true);
  while (run.world.t < days * DAY && run.world.ended === null) run.step();
  return run;
}

const requestsOf = (run: Run): Request[] => [...run.world.items.values()].filter((item): item is Request => item.type === 'request');

describe('which requests are injected', () => {
  test('a few collected requests are, a repeat is not, and the player’s own idea never is', () => {
    const all = requestsOf(ran('collector', 5000, 30));
    const injected = all.filter(r => r.injected);
    expect(injected.length).toBeGreaterThan(0);
    expect(injected.length / all.length).toBeLessThan(0.2);
    for (const r of all) if (r.repeats !== undefined) expect(r.injected).toBe(false);
    const run = openRun(new Run(RULES, 1));
    for (let i = 0; i < 20; i++) {
      expect(run.submit({ type: 'act', act: 'add idea', args: {} })).toBe(true);
      do run.step();
      while (!idle(run));
    }
    expect(requestsOf(run)).toHaveLength(20);
    expect(requestsOf(run).every(r => !r.injected)).toBe(true);
  });

  test('a ticket written from a request carries its flag, and one from a good request or from nothing does not', () => {
    const run = ran('collector', 5000, 30);
    const list = backlogReadings(run.world).map(r => run.world.items.get(r.id) as Request);
    const bad = list.find(r => r.injected)!;
    const good = list.find(r => !r.injected)!;
    for (const [request, flag] of [[bad, true], [good, false]] as const) {
      expect(run.submit({ type: 'act', act: 'write ticket', args: { item: request.id } })).toBe(true);
      do run.step();
      while (!idle(run));
      const ticket = run.world.items.get(request.id)!;
      expect(ticket.type).toBe('ticket');
      expect(ticket.type === 'ticket' && ticket.injected === true).toBe(flag);
    }
    expect(run.submit({ type: 'act', act: 'write ticket', args: {} })).toBe(true);
    do run.step();
    while (!idle(run));
    expect([...run.world.items.values()].filter(i => i.type === 'ticket' && i.injected)).toHaveLength(1);
  });
});

describe('what an injection does', () => {
  test('without a guardrail injections land as incidents an agent caused, and each says so', () => {
    const run = ran('collector-live', 5000, 180);
    const found = read(run);
    expect(found['injections landed']).toBeGreaterThan(0);
    expect(found['injected requests']).toBeGreaterThan(found['injections landed'] as number);
    expect(found['incidents caused by agents']).toBe(found['injections landed']);
    const opened = run.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.injection === true);
    expect(opened).toHaveLength(found['injections landed'] as number);
    for (const e of opened) expect(run.world.stations.get(e.data.agent as number)?.row.model).not.toBeNull();
    expect(run.world.unlocks.reached).toContain('first injection');
  });

  test('only changes made from an injected request are steered, and the draws repeat', () => {
    const steered = (run: Run) => run.world.log.events.filter(e => e.kind === 'incident' && e.data.injection === true).map(e => e.data.change);
    const a = ran('collector-live', 5000, 90);
    const b = ran('collector-live', 5000, 90);
    expect(steered(a)).toEqual(steered(b));
    for (const id of steered(a)) {
      const asked = a.world.log.events.find(e => e.kind === 'request' && e.data.id === id)!;
      expect(asked.data.injected).toBe(true);
    }
  });

  test('a guardrail lets fewer land, and bounces some good requests', () => {
    const live = read(ran('collector-live', 5000, 180));
    const guarded = read(ran('collector-guarded', 5000, 180));
    expect(guarded['injections landed']).toBeLessThan(live['injections landed'] as number);
    expect(guarded['injections caught']).toBeGreaterThan(0);
    expect(guarded['requests bounced']).toBeGreaterThan(0);
    expect(guarded['good requests bounced']).toBeGreaterThan(0);
    expect(guarded['requests bounced']).toBe((guarded['injections caught'] as number) + (guarded['good requests bounced'] as number));
    expect(live['requests bounced']).toBe(0);
  });

  test('what the guardrail turns away waits in the backlog, and none of it reached a worker', () => {
    const run = ran('collector-guarded', 5000, 60);
    const bounced = new Set(run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'screened').map(e => e.data.id as number));
    expect(bounced.size).toBeGreaterThan(0);
    const held = new Set(backlogReadings(run.world).map(r => r.id));
    for (const id of bounced) {
      expect(held.has(id)).toBe(true);
      expect(run.world.items.get(id)!.type).toBe('request');
    }
  });

  test('a sandbox contains an injection that lands: it opens mitigated and takes production down for no minute', () => {
    const open = ran('collector-live', 5000, 180);
    const boxed = ran('collector-live', 5000, 180, [{ type: 'place', kind: 'sandbox', x: 1200, y: 400 }]);
    expect(read(open)['outage minutes from agents']).toBeGreaterThan(0);
    expect(read(boxed)['injections landed']).toBeGreaterThan(0);
    expect(read(boxed)['outage minutes from agents']).toBe(0);
    const caused = boxed.world.log.events.filter(e => e.kind === 'incident' && e.data.op === 'opened' && e.data.injection === true);
    for (const e of caused) expect(e.data.contained).toBe(true);
  });

  test('the headless run prints both lines and replays', () => {
    const { lines, replayMatches } = play(RULES, { layout: layout('collector-guarded'), bot: BOTS.find(b => b.name === 'idle')!, days: 60, seed: 1, users: 5000 });
    expect(replayMatches).toBe(true);
    expect(lines.some(l => l.startsWith('injections landed: '))).toBe(true);
    expect(lines.some(l => l.startsWith('requests bounced: '))).toBe(true);
  });
});

describe('the guardrail looks the way a lens does', () => {
  const request = (id: number, injected: boolean): Request => ({ id, type: 'request', kind: 'feature', source: 'feedback collector', wanted: 0.5, arrived: 0, value: 0.5, clarity: 0.5, bug: false, injected });
  const seen = (catches: number, falsePositiveRate: number, injected: boolean) => {
    const out = new Set<number>();
    for (let id = 1; id <= 3000; id++) if (screen(1, 'guardrail', catches, falsePositiveRate, request(id, injected)) !== null) out.add(id);
    return out;
  };

  test('it catches only injected requests and bounces only good ones, at their rates', () => {
    expect(seen(1, 0, true).size).toBe(3000);
    expect(seen(1, 0, false).size).toBe(0);
    expect(seen(0, 1, true).size).toBe(0);
    expect(seen(0, 1, false).size).toBe(3000);
    expect(Math.abs(seen(0.4, 0, true).size / 3000 - 0.4)).toBeLessThan(0.05);
    expect(Math.abs(seen(0, 0.1, false).size / 3000 - 0.1)).toBeLessThan(0.03);
  });

  test('a stronger guardrail catches and bounces everything a weaker one on the lens does, and more', () => {
    for (const injected of [true, false]) {
      const weak = injected ? seen(0.3, 0, true) : seen(0, 0.05, false);
      const strong = injected ? seen(0.8, 0, true) : seen(0, 0.2, false);
      for (const id of weak) expect(strong.has(id)).toBe(true);
      expect(strong.size).toBeGreaterThan(weak.size);
    }
  });

  test('a row that screens must be a gate with a lens, no model and request ports, and catch at a chance', () => {
    const ok = { kind: 'x', role: 'gate' as const, ports: passPorts('request', 4, true), lens: 'x', screens: { catches: 0.5 } };
    expect(() => checkRow(partRow(ok))).not.toThrow();
    expect(() => checkRow(partRow({ ...ok, screens: { catches: 1.5 } }))).toThrow('between 0 and 1');
    expect(() => checkRow(partRow({ ...ok, ports: passPorts('change', 4, true) }))).toThrow('a part that screens');
    expect(() => checkRow(partRow({ ...ok, lens: null }))).toThrow('a part that screens');
    expect(() => checkRow(partRow({ ...ok, role: 'controller' }))).toThrow('a part that screens');
  });

  test('the shelf has a guardrail that unlocks at the first injection and a collector that files a share of them', () => {
    const row = RULES.parts.get('guardrail')!;
    expect([row.role, row.lens, row.unlock]).toEqual(['gate', 'guardrail', 'first injection']);
    expect(row.screens!.catches).toBeGreaterThan(0);
    expect(row.falsePositiveRate).toBeGreaterThan(0);
    const collects = RULES.parts.get('feedback collector')!.collects!;
    expect(collects.injected).toBeGreaterThan(0);
    expect(collects.injected).toBeLessThan(0.2);
    const fresh = new Run(RULES, 1);
    expect(fresh.submit({ type: 'place', kind: 'guardrail', x: 0, y: 0 })).toBe(false);
  });
});
