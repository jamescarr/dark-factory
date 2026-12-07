import { describe, expect, test } from 'bun:test';
import { BACKLOG_KEPT, BACKLOG_VERBS, describeRequest, describeRoutes, describeShipped, narrow, offerOn, OWN_IDEA, sourceIcon } from '../../src/app/backlog';
import { iconFor } from '../../src/app/icons';
import { verb } from '../../src/app/queue';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { REASONS } from '../../src/engine/reasons';
import { backlogReadings, builtRequests, offerReadings, offerRefusal, waitingReadings, type BacklogReading, type BuiltRequest } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;

const request = (over: Partial<BacklogReading> = {}): BacklogReading => ({ id: 3, kind: 'feature', source: 'feedback collector', wanted: 0.62, arrived: 4, waited: 3, ...over });
const built = (over: Partial<BuiltRequest> = {}): BuiltRequest => ({ id: 3, kind: 'feature', source: 'feedback collector', wanted: 0.62, arrived: 4, value: null, ...over });

/** The collector layout with 1,000 users pinned, run to the end of `days`. */
function collected(days: number): Run {
  const run = new Run(RULES, 1);
  for (const command of LAYOUTS.find(l => l.name === 'collector')!.inputs) expect(run.submit(command)).toBe(true);
  expect(run.submit({ type: 'traffic', users: 1000 })).toBe(true);
  while (run.world.t < days * DAY) run.step();
  return run;
}

const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
const act = (name: string, args: Record<string, number | string>): Command => ({ type: 'act', act: name, args });

/** What the panel does for a verb on a request: the offers on that request alone, then issuing the one for `name`. */
function offerFor(run: Run, name: string, id: number) {
  const rows = narrow(waitingReadings(run.world), id);
  return { rows, offer: offerOn(offerReadings(run.world, rows, null), name, id) };
}

function press(run: Run, name: string, id: number): void {
  const { offer } = offerFor(run, name, id);
  expect(offer).not.toBeNull();
  expect(run.submit({ type: 'act', act: offer!.act, args: offer!.args })).toBe(true);
  do run.step();
  while (!idle(run));
}

describe('the words of the backlog', () => {
  test('a request reads as its number and kind, its source, how much users seem to want it and how long it waited', () => {
    expect(describeRequest(request())).toEqual({ id: 3, title: 'Request 3, feature', detail: 'From feedback collector, wanted 62%, waited 3 d' });
    expect(describeRequest(request({ source: OWN_IDEA, wanted: 0, waited: 0, kind: 'bug' }))).toEqual({ id: 3, title: 'Request 3, bug', detail: 'Your idea, wanted 0%, arrived today' });
  });

  test('a shipped request says what it was worth only when a sensor has revealed it', () => {
    expect(describeShipped(built()).worth).toBe('Worth not known');
    expect(describeShipped(built({ value: 0.31 })).worth).toBe('Worth 31%');
    expect(describeShipped(built({ value: 0 })).worth).toBe('Worth 0%');
  });

  test('the verbs are the three that work on a request, and each reads as one word or its whole name', () => {
    const names = [...RULES.acts.keys()];
    for (const act of BACKLOG_VERBS.filter(name => names.includes(name))) expect(names).toContain(act);
    expect(BACKLOG_VERBS.map(act => verb(act, names))).toEqual(['Write ticket', 'Refine', 'Drop']);
    expect(BACKLOG_KEPT.waiting).toBeGreaterThan(0);
  });

  test('a request shows the icon of its source, the player’s own idea has one of its own, and a source with no icon falls back to its role', () => {
    const own = iconFor({ icon: sourceIcon(OWN_IDEA, undefined), role: 'source' });
    const collector = iconFor({ icon: sourceIcon('feedback collector', RULES.parts.get('feedback collector')!.icon), role: 'source' });
    expect(own.name).toBe('idea');
    expect(collector.name).toBe('feedback-collector');
    expect(own.d).not.toBe(collector.d);
    expect(iconFor({ icon: sourceIcon('elsewhere', undefined), role: 'source' }).name).toBe('source');
  });

  test('a wire that takes requests before the backlog is said as where they go, and other wires say nothing', () => {
    const names: Record<number, string> = { 5: 'feedback collector 5', 6: 'refinement 6', 7: 'worker mid 7' };
    const wires = [
      { from: 5, to: 6, carries: 'request' as const },
      { from: 6, to: 7, carries: 'ticket' as const },
    ];
    expect(describeRoutes(wires, part => names[part]!)).toEqual(['Requests from feedback collector 5 go to refinement 6.']);
    expect(describeRoutes([], part => names[part]!)).toEqual([]);
  });
});

describe('what the backlog is given', () => {
  test('a request carries only what a player may see of it, and a shipped one only that and a value that may be missing', () => {
    const run = collected(10);
    const rows = backlogReadings(run.world);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(['arrived', 'id', 'kind', 'source', 'waited', 'wanted']);
    expect(builtRequests(run.world)).toEqual([]);
  });

  test('narrowing keeps the one request, in the row that holds it', () => {
    const run = collected(10);
    const [first, second] = backlogReadings(run.world);
    const rows = narrow(waitingReadings(run.world), second!.id);
    expect(rows.map(r => r.ids)).toEqual([[second!.id]]);
    expect(rows[0]!.what).toBe('request');
    expect(narrow(waitingReadings(run.world), null)).toEqual([]);
    expect(narrow(waitingReadings(run.world), first!.id + 100_000)).toEqual([]);
  });
});

describe('a player works a request with the verbs alone', () => {
  test('a collected request becomes a ticket, and the request leaves the backlog', () => {
    const run = collected(10);
    const [first] = backlogReadings(run.world);
    press(run, 'write ticket', first!.id);
    expect(backlogReadings(run.world).some(r => r.id === first!.id)).toBe(false);
    const ticket = run.world.items.get(first!.id)!;
    expect(ticket.type).toBe('ticket');
    expect(run.world.hand.desk).toContain(first!.id);
  });

  test('while the act waits in the hand the button is refused for that request, and it never turns into a ticket from nothing', () => {
    const run = collected(10);
    const [first] = backlogReadings(run.world);
    expect(run.submit(act('write ticket', { item: first!.id }))).toBe(true);
    const { rows, offer } = offerFor(run, 'write ticket', first!.id);
    expect(offer).toBeNull();
    expect(offerRefusal(run.world, 'write ticket', rows, null)).toBe(REASONS.actInHand);
  });

  test('a request can be dropped and is gone for good, and a ticket made from one is not a request to drop', () => {
    const run = collected(10);
    const [first, second] = backlogReadings(run.world);
    press(run, 'drop request', first!.id);
    expect(backlogReadings(run.world).some(r => r.id === first!.id)).toBe(false);
    expect(run.world.items.has(first!.id)).toBe(false);
    expect(run.world.log.events.some(e => e.kind === 'request' && e.data.op === 'dropped' && e.data.id === first!.id)).toBe(true);
    press(run, 'write ticket', second!.id);
    expect(offerFor(run, 'drop request', second!.id).offer).toBeNull();
    expect(run.submit(act('drop request', { item: second!.id }))).toBe(false);
  });

  test('a request shipped from the backlog shows no value until analytics has revealed it, then shows it', () => {
    const run = collected(10);
    const [first] = backlogReadings(run.world);
    press(run, 'write ticket', first!.id);
    // The loudest-first bot places a worker, a deploy, production and analytics, and works the ticket on the desk.
    const policy = BOTS.find(b => b.name === 'loudest-first')!.start();
    const shipped = (): BuiltRequest | undefined => builtRequests(run.world).find(b => b.id === first!.id);
    let before: BuiltRequest | undefined;
    while (run.world.t < 120 * DAY && run.world.ended === null) {
      for (const command of policy(run.world)) run.submit(command);
      run.step();
      const now = shipped();
      if (now && before === undefined) before = now;
      if (now?.value != null) break;
    }
    expect(before).toBeDefined();
    expect(before!.value).toBeNull();
    const after = shipped()!;
    expect(after.value).toBeGreaterThan(0);
    expect(after.value).toBeLessThanOrEqual(1);
    expect([after.kind, after.source, after.wanted, after.arrived]).toEqual([before!.kind, before!.source, before!.wanted, before!.arrived]);
    expect(Object.keys(after).sort()).toEqual(['arrived', 'id', 'kind', 'source', 'value', 'wanted']);
  });

  test('without analytics a shipped request’s value stays unknown however long it has been live', () => {
    const run = collected(10);
    const [first] = backlogReadings(run.world);
    press(run, 'write ticket', first!.id);
    const policy = BOTS.find(b => b.name === 'loudest-first')!.start();
    while (run.world.t < 90 * DAY && run.world.ended === null) {
      for (const command of policy(run.world)) {
        if (command.type === 'place' && command.kind === 'analytics') continue;
        run.submit(command);
      }
      run.step();
    }
    const shipped = builtRequests(run.world);
    expect(shipped.length).toBeGreaterThan(0);
    expect(shipped.every(b => b.value === null)).toBe(true);
  });
});

describe('nothing to work on', () => {
  test('with no request in the backlog no verb is on offer for one', () => {
    const run = openRun(new Run(RULES, 1));
    expect(offerOn(offerReadings(run.world, narrow(waitingReadings(run.world), 1), null), 'write ticket', 1)).toBeNull();
    expect(offerOn(offerReadings(run.world, narrow(waitingReadings(run.world), 1), null), 'drop request', 1)).toBeNull();
  });
});
