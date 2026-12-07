import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { actTargets, offerReadings, waitingReadings, type WaitingReading } from '../../src/engine/readings';
import { describeHand, describeOffer, describeWaiting, keptTargets, needChoices, refused, verb, verbOrder, withNeed } from '../../src/app/queue';
import { NEEDS } from '../../src/engine/market';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const name = (part: number) => `worker mid ${part}`;
const row = (over: Partial<WaitingReading>): WaitingReading => ({ what: 'ticket', arg: 'item', place: 'desk', part: 0, port: '', state: '', gate: 0, conflict: false, ids: [4], ...over });

describe('the words of the queue', () => {
  test('Prompt is the first verb on screen whatever order the acts are registered in', () => {
    const names = [...RULES.acts.keys()];
    expect(names[0]).not.toBe('prompt');
    const order = verbOrder(names);
    expect(order[0]).toBe('prompt');
    expect(order.slice(1)).toEqual(names.filter(n => n !== 'prompt'));
    expect(verbOrder(['merge', 'deploy'])).toEqual(['merge', 'deploy']);
  });

  test('a button carries one verb in sentence case, and the whole act name when two acts share their first word', () => {
    const names = verbOrder([...RULES.acts.keys()]);
    expect(names.map(act => verb(act, names))).toEqual(['Prompt', 'Add', 'Answer', 'Deploy', 'Drop', 'Improve', 'Launch', 'Merge', 'Move', 'Re-prompt', 'Read', 'Refine', 'Respond', 'Sunset', 'Update', 'Write scenario', 'Write ticket']);
    expect(new Set(names.map(act => verb(act, names))).size).toBe(names.length);
  });

  test('a row says what waits, in what state, and where', () => {
    expect(describeWaiting(row({}), name)).toMatchObject({ title: 'Ticket 4', where: 'Your desk', count: 1 });
    expect(describeWaiting(row({ what: 'change', place: 'held', part: 2, port: 'done', state: 'unread', ids: [5, 6, 9] }), name)).toMatchObject({
      title: '3 changes, not read',
      where: 'worker mid 2, done',
      count: 3,
    });
    // A failed change names the gate that failed it, or says that no gate looked at it.
    expect(describeWaiting(row({ what: 'change', place: 'held', part: 2, port: 'failed', state: 'failed', gate: 2, ids: [5] }), name).title).toBe('Change 5, failed at worker mid 2');
    expect(describeWaiting(row({ what: 'change', place: 'held', part: 2, port: 'done', state: 'failed', gate: 0, ids: [5, 6] }), name).title).toBe('2 changes, failed, no gate looked at it');
    // The gate may have been removed since.
    expect(describeWaiting(row({ what: 'change', place: 'held', part: 2, port: 'failed', state: 'failed', gate: 7, ids: [5] }), () => '').title).toBe('Change 5, failed at a gate that was removed');
    expect(describeWaiting(row({ what: 'incident', arg: 'incident', place: 'production', state: 'mitigate', ids: [1] }), name)).toMatchObject({
      title: 'Incident 1, mitigate',
      where: 'Production',
    });
  });

  test('two rows differ by key whenever what or where or state or gate differ', () => {
    const keys = [row({}), row({ state: 'x' }), row({ place: 'held', part: 1, port: 'done' }), row({ what: 'change' }), row({ what: 'change', state: 'failed', gate: 3 })].map(r => describeWaiting(r, name).key);
    expect(new Set(keys).size).toBe(5);
  });

  test('an offer names its thing, its part and its minutes', () => {
    const rows = [row({})];
    expect(describeOffer({ act: 'prompt', args: { item: 4, part: 1 }, minutes: 20 }, rows, name)).toBe('Prompt: ticket 4, worker mid 1, 20 min');
    expect(describeOffer({ act: 'write ticket', args: {}, minutes: 30 }, rows, name)).toBe('Write ticket: 30 min');
    expect(describeOffer({ act: 'move item', args: { item: 4, part: 1, port: 'tickets' }, minutes: 5 }, rows, name)).toBe('Move item: ticket 4, worker mid 1 tickets, 5 min');
    expect(refused('read result', 'no change is held')).toBe('Read result: no change is held');
  });

  test('the hand says what it is doing, how long is left and what is queued', () => {
    expect(describeHand([])).toEqual({ now: 'Nothing', next: 'Nothing' });
    expect(describeHand([{ id: 1, act: 'prompt', left: 12 }])).toEqual({ now: 'Prompt, 12 min left', next: 'Nothing' });
    const queued = ['merge', 'read result', 'write ticket', 'deploy', 'respond'].map((act, i) => ({ id: i + 2, act, left: null }));
    expect(describeHand([{ id: 1, act: 'prompt', left: 1 }, ...queued])).toEqual({ now: 'Prompt, 1 min left', next: 'Merge, Read result, Write ticket, +2' });
    // Issued since the last minute: not started yet, and named in hand all the same.
    expect(describeHand(queued.slice(0, 2))).toEqual({ now: 'Merge, not started', next: 'Read result' });
  });
});

describe('the Need list', () => {
  test('offers no need and each need as a plain number, and nothing else', () => {
    expect(needChoices()).toEqual([{ value: '', label: 'no need' }, ...Array.from({ length: NEEDS }, (_, i) => ({ value: String(i), label: String(i + 1) }))]);
  });

  test('a new idea and a new ticket take the chosen need, and the ticket the run makes answers it', () => {
    const run = openRun(new Run(RULES, 1));
    const offer = (act: string) => offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === act)!;
    expect(withNeed(offer('add idea'), 1).args).toEqual({ need: 1 });
    const ticket = withNeed(offer('write ticket'), 2);
    expect(describeOffer(ticket, [], name)).toBe('Write ticket: need 3, 30 min');
    expect(run.submit({ type: 'act', act: ticket.act, args: ticket.args })).toBe(true);
    while (run.world.hand.current !== null || run.world.hand.queue.length > 0) run.step();
    const written = [...run.world.items.values()].find(item => item.type === 'ticket');
    expect(written?.type === 'ticket' && written.need).toBe(2);
  });

  test('no need, another act, or an offer on something that waits is left as the engine made it', () => {
    const bare = { act: 'write ticket', args: {}, minutes: 30 };
    expect(withNeed(bare, null)).toBe(bare);
    const fromRequest = { act: 'write ticket', args: { item: 7 }, minutes: 30 };
    expect(withNeed(fromRequest, 4)).toBe(fromRequest);
    const prompt = { act: 'prompt', args: { part: 1 }, minutes: 20 };
    expect(withNeed(prompt, 4)).toBe(prompt);
  });
});

describe('the Prompt to list', () => {
  test('keeps naming the worker while it is busy, so the verbs under it do not move, and drops a removed part', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    const placed = (part: number) => run.world.parts.has(part);
    const free = actTargets(run.world, 'prompt');
    expect(free).toEqual([1]);
    const offer = offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === 'prompt')!;
    expect(run.submit({ type: 'act', act: offer.act, args: offer.args })).toBe(true);
    while (run.world.stations.get(1)!.work.length === 0) run.step();
    // The only worker is at work: Prompt could go nowhere, and the list still names it.
    expect(actTargets(run.world, 'prompt')).toEqual([]);
    const kept = keptTargets(actTargets(run.world, 'prompt'), free, placed);
    expect(kept).toEqual([1]);
    expect(keptTargets([2], kept, placed)).toEqual([2]);
    expect(run.submit({ type: 'remove', id: 1 })).toBe(true);
    expect(keptTargets(actTargets(run.world, 'prompt'), kept, placed)).toEqual([]);
  });
});
