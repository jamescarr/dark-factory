import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { REASONS } from '../../src/engine/reasons';
import { actReadings, actRefusal, actTargets, itemReadings, offerReadings, offerRefusal, waitingReadings, whyReadings, type OfferReading } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { describeItem } from '../../src/app/items';
import { describeWaiting } from '../../src/app/queue';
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
    expect(offers(run).map(o => o.act)).toEqual(['add idea', 'write ticket']);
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

  test('the parts Prompt could go to are the workers with a free place, and Prompt takes the one the player chose', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    run.submit({ type: 'place', kind: 'deploy', x: 400, y: 0 });
    run.submit({ type: 'place', kind: 'worker mid', x: 800, y: 0 });
    expect(actTargets(run.world, 'prompt')).toEqual([1, 3]);
    expect(offer(run, 'prompt', 3)!.args.part).toBe(3);
    // Worker 1 at work has no free place: only worker 3 can take the next prompt.
    take(run, 'prompt', 1);
    expect(run.world.stations.get(1)!.work).toHaveLength(1);
    expect(actTargets(run.world, 'prompt')).toEqual([3]);
    expect(actTargets(run.world, 'no such act')).toEqual([]);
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
      expect(Object.keys(row).sort()).toEqual(['arg', 'conflict', 'gate', 'ids', 'part', 'place', 'port', 'state', 'what']);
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

const refusalOf = (run: Run, act: string, part: number | null = null) => offerRefusal(run.world, act, waitingReadings(run.world), part);

describe('why an act has no offer', () => {
  test('every act without an offer names the engine reason that whyReadings gives for the world', () => {
    const run = openRun(new Run(RULES, 1));
    const offered = new Set(offers(run).map(o => o.act));
    const why = new Map(whyReadings(run.world).map(w => [w.act, w.reason]));
    for (const act of RULES.acts.keys()) {
      if (offered.has(act)) continue;
      expect(refusalOf(run, act)).toBe(why.get(act)!);
    }
    expect(refusalOf(run, 'read result')).toBe(REASONS.noChangeHeld);
    expect(refusalOf(run, 'merge')).toBe(REASONS.noChangeHeld);
    expect(refusalOf(run, 'respond')).toBe(REASONS.noIncident);
  });

  test('an act the hand already holds for the only thing it could take says so', () => {
    const run = openRun(new Run(RULES, 1));
    run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
    take(run, 'write ticket');
    take(run, 'prompt');
    while (waitingReadings(run.world).length === 0) run.step();
    expect(offer(run, 'read result')).toBeDefined();
    expect(actRefusal(run.world, 'read result', { item: 1 })).toBeNull();
    // Issued and not yet done: the one change it could take is named by the hand.
    expect(run.submit({ type: 'act', act: 'read result', args: { item: 1 } })).toBe(true);
    expect(offer(run, 'read result')).toBeUndefined();
    expect(refusalOf(run, 'read result')).toBe(REASONS.actInHand);
    expect(actRefusal(run.world, 'read result', { item: 1 })).toBe(REASONS.actInHand);
  });

  test('an act the engine refuses is asked with its own words, and an unknown act has a reason too', () => {
    const run = openRun(new Run(RULES, 1));
    expect(actRefusal(run.world, 'respond', { incident: 9 })).toBe(REASONS.noIncidentNamed);
    expect(actRefusal(run.world, 'no such act', {})).toBe(REASONS.noSuchAct);
    while (run.world.ended === null) run.step();
    expect(refusalOf(run, 'write ticket')).toBe(REASONS.runEnded);
    expect(actRefusal(run.world, 'write ticket', {})).toBe(REASONS.runEnded);
  });
});

describe('which gate failed a change', () => {
  test('a change a gate failed names that gate, in the queue and on the item', () => {
    const run = openRun(new Run(RULES, 1));
    for (const command of LAYOUTS.find(l => l.name === 'gate-once')!.inputs) run.submit(command);
    for (let i = 0; i < 1440; i++) run.step();
    const failed = waitingReadings(run.world).filter(r => r.what === 'change' && r.state === 'failed');
    expect(failed.length).toBeGreaterThan(0);
    for (const row of failed) {
      expect(row.gate).toBeGreaterThan(0);
      expect(RULES.parts.get(run.world.parts.get(row.gate)!.kind)!.lens).not.toBeNull();
    }
    const name = (part: number) => `${run.world.parts.get(part)!.kind} ${part}`;
    const row = failed[0]!;
    expect(describeWaiting(row, name).title).toContain(`failed at ${name(row.gate)}`);
    const note = describeItem(itemReadings(run.world, row.ids[0]!), name)!;
    expect(note.facts).toContainEqual({ key: 'failed', value: `at ${name(row.gate)}` });
  });

  test('a change only the player read as failed says that no gate looked at it', () => {
    let read = 0;
    for (let seed = 1; seed <= 40 && read === 0; seed++) {
      const run = openRun(new Run(RULES, seed));
      run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 });
      take(run, 'write ticket');
      take(run, 'prompt');
      while (waitingReadings(run.world).length === 0) run.step();
      take(run, 'read result');
      const row = waitingReadings(run.world)[0]!;
      if (row.state !== 'failed') continue;
      read = seed;
      expect(row.gate).toBe(0);
      expect(describeWaiting(row, () => 'part').title).toBe('Change 1, failed, no gate looked at it');
      const note = describeItem(itemReadings(run.world, 1), () => 'part')!;
      expect(note.facts).toContainEqual({ key: 'failed', value: 'no gate looked at it' });
    }
    expect(read).toBeGreaterThan(0);
  });
});
