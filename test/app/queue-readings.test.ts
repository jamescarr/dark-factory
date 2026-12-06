import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { actReadings, offerReadings, waitingReadings, type OfferReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';

const offers = (run: Run, part: number | null = null) => offerReadings(run.world, waitingReadings(run.world), part);
const offer = (run: Run, act: string, part: number | null = null) => offers(run, part).find(o => o.act === act);
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;

/** Takes the offer of `act` as a button would, then steps until the hand has done with it. */
function take(run: Run, act: string, part: number | null = null): OfferReading {
  const found = offer(run, act, part);
  expect(found).toBeDefined();
  expect(run.submit({ type: 'act', act, args: found!.args })).toBe(true);
  do run.step();
  while (!idle(run));
  return found!;
}

describe('the offers the queue panel takes its verbs from', () => {
  test('from an empty board the offers alone ship one change, each naming what it acts on', () => {
    const run = openRun(new Run(RULES, 1));
    expect(offers(run).map(o => o.act)).toEqual(['write ticket']);
    expect(run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 })).toBe(true);

    expect(take(run, 'write ticket').args).toEqual({});
    expect(waitingReadings(run.world).map(r => [r.what, r.place, r.state, r.ids.length])).toEqual([['ticket', 'desk', '', 1]]);

    const prompt = take(run, 'prompt');
    expect(prompt.args).toEqual({ item: 1, part: 1 });
    expect(prompt.minutes).toBe(RULES.acts.get('prompt')!.minutes(run.world, prompt.args));
    // The run takes game time; nothing waits for the player while it works.
    expect(waitingReadings(run.world)).toEqual([]);
    while (waitingReadings(run.world).length === 0) run.step();
    expect(waitingReadings(run.world).map(r => [r.what, r.place, r.part, r.port, r.state])).toEqual([['change', 'held', 1, 'done', 'unread']]);

    take(run, 'read result');
    const state = waitingReadings(run.world)[0]!.state;
    expect(['read', 'failed']).toContain(state);
    // Merge is offered for a change the player has read, whatever was found.
    take(run, 'merge');
    expect(waitingReadings(run.world).map(r => [r.what, r.state])).toEqual([['change', 'merged']]);
    expect(run.world.log.events.filter(e => e.kind === 'item' && e.data.op === 'merged' && e.data.by === 'hand')).toHaveLength(1);
    expect(offer(run, 'merge')).toBeUndefined();
  });

  test('a prompt already in the hand for the oldest ticket moves the next offer to the next ticket', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'worker mid', x: 200, y: 0 });
    take(run, 'write ticket');
    take(run, 'write ticket');
    const first = offer(run, 'prompt')!;
    expect(first.args).toEqual({ item: 1, part: 1 });
    expect(run.submit({ type: 'act', act: 'prompt', args: first.args })).toBe(true);
    expect(offer(run, 'prompt')!.args).toEqual({ item: 2, part: 1 });
    expect(actReadings(run.world).map(a => [a.act, a.left])).toEqual([['prompt', null]]);
    run.step();
    expect(actReadings(run.world)[0]!.left).toBe(RULES.acts.get('prompt')!.minutes(run.world, first.args) - 1);
  });

  test('the acts the hand holds are listed in hand first, then queued oldest first', () => {
    const run = openRun(new Run(RULES, 1));
    for (const act of ['write ticket', 'write ticket', 'write ticket']) run.submit({ type: 'act', act, args: {} });
    run.step();
    expect(actReadings(run.world).map(a => [a.id, a.left === null ? null : 'minutes'])).toEqual([[1, 'minutes'], [2, null], [3, null]]);
    expect(actReadings(new Run(RULES, 1).world)).toEqual([]);
  });

  test('an act that needs a part is offered with the part the player chose first, and move item only with a port', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'worker mid', x: 200, y: 0 });
    take(run, 'write ticket');
    expect(offer(run, 'prompt')!.args).toEqual({ item: 1, part: 1 });
    expect(offer(run, 'prompt', 2)!.args).toEqual({ item: 1, part: 2 });
    expect(offer(run, 'move item')).toBeUndefined();
    expect(offer(run, 'move item', 2)!.args).toEqual({ item: 1, part: 2, port: 'tickets' });
  });

  test('deploy is offered with a part and nothing else, and not before a merged change waits', () => {
    const run = openRun(new Run(RULES, 1));
    for (const command of LAYOUTS.find(l => l.name === 'deploy-nightly')!.inputs) run.submit(command);
    expect(offer(run, 'deploy')).toBeUndefined();
    for (const o of offers(run)) expect(Object.keys(o.args).every(k => k === 'part' || k === 'item' || k === 'incident')).toBe(true);
  });

  test('a waiting row never carries a hidden quality, how hard the work is or a failure report', () => {
    const run = openRun(new Run(RULES, 1));
    for (const command of LAYOUTS.find(l => l.name === 'unwired')!.inputs) run.submit(command);
    for (let i = 0; i < 1440; i++) run.step();
    const rows = waitingReadings(run.world);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(Object.keys(row).sort()).toEqual(['arg', 'ids', 'part', 'place', 'port', 'state', 'what']);
    }
    expect(rows.every(r => r.place === 'held')).toBe(true);
    expect(rows.reduce((n, r) => n + r.ids.length, 0)).toBe(24);
  });

  test('an ended run offers nothing', () => {
    const run = openRun(new Run(RULES, 1));
    while (run.world.ended === null) run.step();
    expect(offers(run)).toEqual([]);
  });
});
