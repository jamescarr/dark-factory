import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { held } from '../../src/engine/held';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { play } from '../../src/engine/play';
import { ASK_BELOW, asking, chatted, QUESTION, questionsOf, WAIT } from '../../src/engine/questions';
import { actRefusal, offerReadings, waitingReadings, whyReadings } from '../../src/engine/readings';
import { REASONS } from '../../src/engine/reasons';
import { Run } from '../../src/engine/run';
import { BACKLOG_ACCESS, TOOLS } from '../../src/engine/tracker';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const row = (kind: string) => RULES.parts.get(kind)!;
const act = (name: string, args: Record<string, number | string> = {}): Command => ({ type: 'act', act: name, args });
const idle = (run: Run) => run.world.hand.queue.length === 0 && run.world.hand.current === null;
const events = (run: Run, kind: string, op?: string) => run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const taken = (run: Run) => events(run, 'item', 'taken');
const line = (lines: readonly string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));

function submit(run: Run, commands: readonly Command[]): void {
  for (const command of commands) expect(run.submit(command)).toBe(true);
}

function stepUntil(run: Run, done: () => boolean, limit = 10 * DAY): void {
  const end = run.world.t + limit;
  while (!done() && run.world.t < end) run.step();
  expect(done()).toBe(true);
}

/** A collector, a worker taking requests, a tracker connector at `comment` access and the traffic to fill the backlog; `extra` is applied after. Parts 1 to 3. */
function rigged(extra: readonly Command[] = [], access = 1): Run {
  const run = openRun(new Run(RULES, 1));
  submit(run, [
    { type: 'place', kind: 'feedback collector', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'tracker connector', x: 480, y: 0 },
    { type: 'wire', from: 3, fromPort: 'tools', to: 2, toPort: 'tools' },
    { type: 'set', id: 2, setting: 'takes', value: 1 },
    ...(access === 0 ? [] : [{ type: 'set', id: 3, setting: 'access', value: access } satisfies Command]),
    ...extra,
    { type: 'traffic', users: 1000 },
  ]);
  return run;
}

const CHAT: readonly Command[] = [
  { type: 'place', kind: 'chat connector', x: 480, y: 160 },
  { type: 'wire', from: 4, fromPort: 'tools', to: 2, toPort: 'tools' },
];
const LONG_WAIT: Command = { type: 'set', id: 2, setting: 'wait', value: 168 };

describe('the rows', () => {
  const worker = row('worker mid');
  const chat = row('chat connector');

  test('the three workers list ask below and wait, with the tools input, and nothing else does', () => {
    const tooled = [...RULES.parts.values()].filter(r => r.ports.some(p => p.dir === 'in' && p.name === TOOLS.name)).map(r => r.kind);
    expect(tooled.sort()).toEqual(['worker cheap', 'worker mid', 'worker top']);
    for (const r of RULES.parts.values()) {
      for (const name of [ASK_BELOW.name, WAIT.name]) expect(r.settings.some(s => s.name === name)).toBe(tooled.includes(r.kind));
    }
  });

  test('a worker asks below a clarity from 0 to 1 and waits a day to start', () => {
    expect([ASK_BELOW.min, ASK_BELOW.max, WAIT.value]).toEqual([0, 1, 24]);
    expect(ASK_BELOW.value).toBeGreaterThan(0);
  });

  test('only the chat connector chats, and it is a controller with rent, one tools output and no setting', () => {
    expect([...RULES.parts.values()].filter(r => r.chats).map(r => r.kind)).toEqual(['chat connector']);
    expect(chat).toMatchObject({ role: 'controller', unlock: 'first subscriber', connects: false });
    expect(chat.rent).toBeGreaterThan(0);
    expect(chat.ports).toEqual([{ name: 'tools', dir: 'out', carries: 'signal' }]);
    expect(chat.settings).toEqual([]);
  });

  test('a row that breaks the rules of the questions is refused', () => {
    const bad = (spec: Partial<typeof worker>) => () => checkRow(partRow({ ...worker, ...spec }));
    expect(bad({ settings: worker.settings.filter(s => s.name !== ASK_BELOW.name) })).toThrow('has a ask below setting from 0 to 1 in steps of 0.05');
    expect(bad({ settings: worker.settings.map(s => (s.name === WAIT.name ? { ...s, max: 24 } : s)) })).toThrow('has a wait setting from 1 to 168');
    expect(bad({ ports: worker.ports.filter(p => p.name !== TOOLS.name) })).toThrow('only a part with a tools input has a');
    const chats = (spec: Partial<typeof chat>) => () => checkRow(partRow({ ...chat, ...spec }));
    expect(chats({ role: 'worker' })).toThrow('a part that chats is a controller');
    expect(chats({ ports: [] })).toThrow('one signal output');
    expect(chats({ connects: true, settings: [BACKLOG_ACCESS] })).toThrow('does not connect');
  });
});

describe('a worker with comment access', () => {
  test('posts a question about a vague request instead of starting it, and takes the next item while it waits', () => {
    const run = rigged([LONG_WAIT]);
    const state = questionsOf(run.world)!;
    stepUntil(run, () => state.open.size > 0);
    const [id, open] = [...state.open][0]!;
    const request = run.world.items.get(id)!;
    expect(request.type).toBe('request');
    expect(request.type === 'request' && request.clarity).toBeLessThan(ASK_BELOW.value);
    expect(open).toMatchObject({ part: 2, to: 'player' });
    expect(['correctness', 'fit', 'operability', 'maintainability']).toContain(open.field);
    // Parked: on no desk and in no queue or work.
    expect(run.world.hand.desk).not.toContain(id);
    expect(run.world.stations.get(2)!.work.map(w => w.item)).not.toContain(id);
    const asked = events(run, 'question', 'asked')[0]!;
    expect(asked.data).toMatchObject({ id, part: 2, day: Math.floor(asked.t / DAY), field: open.field, to: 'player', until: asked.t + 168 * 60 });
    // The worker does not idle: it takes the next request that comes while the question is open.
    stepUntil(run, () => taken(run).some(e => e.t >= asked.t));
    expect(taken(run).find(e => e.t >= asked.t)!.data.id).not.toBe(id);
    expect(state.open.has(id)).toBe(true);
    expect(state.picked).toBeGreaterThan(0);
  });

  test('asks about an item once, however it came back', () => {
    const run = rigged([{ type: 'set', id: 2, setting: 'wait', value: 1 }]);
    stepUntil(run, () => events(run, 'question', 'withdrawn').length > 0);
    stepUntil(run, () => events(run, 'question', 'asked').length > 20);
    const ids = events(run, 'question', 'asked').map(e => e.data.id);
    expect(new Set(ids).size).toBe(ids.length);
    const first = events(run, 'question', 'withdrawn')[0]!;
    expect(first.t).toBe(events(run, 'question', 'asked').find(e => e.data.id === first.data.id)!.t + 60);
    // Back on the desk as clear as it was, then taken and run without a second question.
    stepUntil(run, () => taken(run).some(e => e.t > first.t && e.data.id === first.data.id));
    stepUntil(run, () => events(run, 'run').some(e => e.data.id === first.data.id));
    expect(events(run, 'run').find(e => e.data.id === first.data.id)!.data.spec).toBe(first.data.clarity);
    expect(events(run, 'question', 'asked').filter(e => e.data.id === first.data.id)).toHaveLength(1);
  });

  test('asks nothing at read access, at ask below 0, below the clarity of what it takes, or with dispatch off', () => {
    const quiet = (run: Run) => {
      stepUntil(run, () => run.world.t >= 2 * DAY);
      expect(taken(run).length + [...held(run.world)].length).toBeGreaterThan(0);
      return events(run, 'question').length;
    };
    expect(quiet(rigged([], 0))).toBe(0);
    expect(quiet(rigged([{ type: 'set', id: 2, setting: 'ask below', value: 0 }]))).toBe(0);
    expect(quiet(rigged([{ type: 'set', id: 2, setting: 'ask below', value: 0.35 }]))).toBe(0);
    expect(quiet(rigged([{ type: 'set', id: 2, setting: 'dispatch', value: 0 }]))).toBe(0);
    expect(quiet(rigged())).toBeGreaterThan(0);
  });

  test('never asks about a ticket the player wrote, which is fully clear', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'place', kind: 'tracker connector', x: 480, y: 0 },
      { type: 'wire', from: 2, fromPort: 'tools', to: 1, toPort: 'tools' },
      { type: 'set', id: 2, setting: 'access', value: 1 },
      { type: 'set', id: 1, setting: 'ask below', value: 1 },
      act('write ticket'),
    ]);
    stepUntil(run, () => taken(run).length > 0);
    expect(events(run, 'question')).toHaveLength(0);
  });

  test('a chat connector alone, with no tracker connector, changes nothing', () => {
    const run = openRun(new Run(RULES, 1));
    submit(run, [
      { type: 'place', kind: 'feedback collector', x: 0, y: 0 },
      { type: 'place', kind: 'worker mid', x: 240, y: 0 },
      { type: 'place', kind: 'chat connector', x: 480, y: 0 },
      { type: 'wire', from: 3, fromPort: 'tools', to: 2, toPort: 'tools' },
      { type: 'set', id: 2, setting: 'takes', value: 1 },
      { type: 'traffic', users: 1000 },
    ]);
    stepUntil(run, () => run.world.t >= 2 * DAY);
    expect(chatted(run.world, 2)).toBe(true);
    expect(taken(run)).toHaveLength(0);
    expect(events(run, 'question')).toHaveLength(0);
  });
});

describe('the act answer', () => {
  test('makes the item fully clear and puts it at the head of the backlog, and a worker takes it', () => {
    const run = rigged([LONG_WAIT]);
    stepUntil(run, () => asking(run.world).length > 0);
    const id = asking(run.world)[0]!;
    // The question waits for the player: an offer, and a row of what waits.
    expect(waitingReadings(run.world).find(r => r.place === 'asked')).toMatchObject({ what: 'request', state: 'asked', ids: [id] });
    expect(offerReadings(run.world, waitingReadings(run.world), null).find(o => o.act === 'answer')).toMatchObject({ args: { item: id }, minutes: 10 });
    expect(whyReadings(run.world).find(r => r.act === 'answer')).toEqual({ act: 'answer', possible: true, reason: null });

    // The worker is held off the backlog, so the answered item stays where the answer put it.
    submit(run, [{ type: 'set', id: 2, setting: 'dispatch', value: 0 }, act('answer', { item: id })]);
    stepUntil(run, () => events(run, 'question', 'answered').length > 0);
    const answered = events(run, 'question', 'answered')[0]!;
    expect(answered.data).toMatchObject({ id, by: 'hand', clarity: 1 });
    expect(answered.t).toBeGreaterThanOrEqual(10);
    expect(asking(run.world)).not.toContain(id);
    expect(waitingReadings(run.world).some(r => r.place === 'asked' && r.ids.includes(id))).toBe(false);
    expect(run.world.hand.desk[0]).toBe(id);
    expect(run.world.items.get(id)).toMatchObject({ clarity: 1 });
    expect(questionsOf(run.world)!.byYou).toBe(1);

    submit(run, [{ type: 'set', id: 2, setting: 'dispatch', value: 1 }]);
    stepUntil(run, () => taken(run).some(e => e.data.id === id));
    expect(events(run, 'question', 'asked').filter(e => e.data.id === id)).toHaveLength(1);
    stepUntil(run, () => events(run, 'run').some(e => e.data.id === id));
    expect(events(run, 'run').find(e => e.data.id === id)!.data.spec).toBe(1);
  });

  test('is refused for an item nobody asked about, for a name that is no item, and when nothing waits for an answer', () => {
    const run = rigged([LONG_WAIT]);
    expect(whyReadings(run.world).find(r => r.act === 'answer')).toEqual({ act: 'answer', possible: false, reason: REASONS.nothingToAnswer });
    expect(actRefusal(run.world, 'answer', {})).toBe(REASONS.nothingToAnswer);
    expect(actRefusal(run.world, 'answer', { item: 'x' })).toBe(REASONS.noItemNamed);
    stepUntil(run, () => asking(run.world).length > 0);
    const other = [...run.world.items.keys()].find(id => !asking(run.world).includes(id))!;
    expect(actRefusal(run.world, 'answer', { item: other })).toBe(REASONS.noQuestionAbout);
    expect(actRefusal(run.world, 'answer', { item: asking(run.world)[0]! })).toBeNull();
  });

  test('is dropped when the question is withdrawn before the hand gets to it', () => {
    const run = rigged([{ type: 'set', id: 2, setting: 'wait', value: 1 }]);
    stepUntil(run, () => asking(run.world).length > 0);
    const id = asking(run.world)[0]!;
    stepUntil(run, () => events(run, 'question', 'withdrawn').some(e => e.data.id === id));
    expect(actRefusal(run.world, 'answer', { item: id })).toBe(REASONS.noQuestionAbout);
  });
});

describe('a chat connector', () => {
  test('sends a collected request\'s question to its sender, who answers after a seeded delay with no player time', () => {
    const run = rigged([...CHAT, LONG_WAIT]);
    expect(chatted(run.world, 2)).toBe(true);
    stepUntil(run, () => events(run, 'question', 'answered').length >= 5, 20 * DAY);
    const asked = events(run, 'question', 'asked');
    expect(asked.every(e => e.data.to === 'requester')).toBe(true);
    expect(asking(run.world)).toEqual([]);
    expect(run.world.hand.byAct.get('answer')).toBeUndefined();
    for (const answered of events(run, 'question', 'answered')) {
      expect(answered.data.by).toBe('requester');
      const when = asked.find(e => e.data.id === answered.data.id)!.t;
      expect(answered.t - when).toBeGreaterThanOrEqual(QUESTION.minDelay * 60);
      expect(answered.t - when).toBeLessThanOrEqual((QUESTION.minDelay + QUESTION.spanDelay) * 60);
    }
  });

  test('is answered with a gain that leaves the request clearer but not always clear, and some never answer', () => {
    const run = rigged([...CHAT, LONG_WAIT]);
    stepUntil(run, () => events(run, 'question', 'answered').length >= 5 && events(run, 'question', 'withdrawn').length >= 1, 40 * DAY);
    const arrived = new Map(events(run, 'request', 'arrived').map(e => [e.data.id, e.data.clarity as number]));
    for (const e of events(run, 'question', 'answered')) {
      const was = arrived.get(e.data.id)!;
      const gain = (e.data.clarity as number) - was;
      expect(gain).toBeGreaterThanOrEqual(Math.min(QUESTION.minGain, 1 - was) - 0.011);
      expect(gain).toBeLessThanOrEqual(QUESTION.minGain + QUESTION.spanGain + 0.011);
    }
    for (const e of events(run, 'question', 'withdrawn')) {
      expect(e.data.by).toBe('withdrawn');
      expect(e.data.clarity).toBe(arrived.get(e.data.id)!);
      // Withdrawn at the end of the wait, which a requester who never answers lets run out.
      expect(e.t - events(run, 'question', 'asked').find(a => a.data.id === e.data.id)!.t).toBe(168 * 60);
    }
  });

  test('a question that still waits when the wait ends is withdrawn even when the requester would have answered later', () => {
    const run = rigged([...CHAT, { type: 'set', id: 2, setting: 'wait', value: 2 }]);
    stepUntil(run, () => events(run, 'question', 'asked').length >= 40, 20 * DAY);
    // A wait of the least delay: every question is withdrawn at two hours or answered at exactly two.
    for (const e of events(run, 'question', 'answered')) {
      expect(e.t - events(run, 'question', 'asked').find(a => a.data.id === e.data.id)!.t).toBe(QUESTION.minDelay * 60);
    }
    expect(events(run, 'question', 'withdrawn').length).toBeGreaterThan(0);
  });

  test('an answer about an injected request leaves the hidden instruction on the item the worker takes', () => {
    const run = rigged([...CHAT, LONG_WAIT]);
    stepUntil(run, () => events(run, 'request', 'arrived').filter(e => e.data.injected === true && events(run, 'question', 'asked').some(q => q.data.id === e.data.id)).length >= 2, 120 * DAY);
    stepUntil(run, () => events(run, 'question', 'answered').some(e => e.data.injected === true), 60 * DAY);
    const injected = events(run, 'question', 'answered').find(e => e.data.injected === true)!;
    expect(events(run, 'request', 'arrived').find(e => e.data.id === injected.data.id)!.data.injected).toBe(true);
    expect(events(run, 'question').filter(e => e.data.injected === true).every(e => events(run, 'request', 'arrived').find(a => a.data.id === e.data.id)!.data.injected === true)).toBe(true);
    stepUntil(run, () => taken(run).some(e => e.t >= injected.t && e.data.id === injected.data.id));
    const item = run.world.items.get(injected.data.id as number)!;
    expect(item.type === 'change' ? item.injected : item.type === 'request' && item.injected).toBe(true);
  });
});

describe('the layouts', () => {
  const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
  const idleBot = BOTS.find(b => b.name === 'idle')!;
  const handBot = BOTS.find(b => b.name === 'hand')!;
  const proof = (name: string, bot = idleBot, days = 60) => play(RULES, { layout: layout(name), bot, days, seed: 1, users: 1000 });

  /** The mean minutes from a request arriving to its merge, over the requests that merged, from the log of a run of the layout. */
  function meanLead(name: string): number {
    const run = new Run(RULES, 1);
    for (const command of layout(name).inputs) expect(run.submit(command)).toBe(true);
    expect(run.submit({ type: 'traffic', users: 1000 })).toBe(true);
    stepUntil(run, () => run.world.t >= 60 * DAY, 60 * DAY);
    const arrived = new Map(events(run, 'request', 'arrived').map(e => [e.data.id, e.t]));
    const leads = events(run, 'item', 'merged').filter(e => arrived.has(e.data.id)).map(e => e.t - arrived.get(e.data.id)!);
    expect(leads.length).toBeGreaterThan(50);
    return leads.reduce((sum, n) => sum + n, 0) / leads.length;
  }

  test('ask-chat needs no acts, asks, works on while it waits, and costs less for each good merge than no-questions', () => {
    const chat = proof('ask-chat');
    expect(chat.replayMatches).toBe(true);
    expect(line(chat.lines, 'questions asked')).toBeGreaterThan(0);
    expect(line(chat.lines, 'picked up while waiting')).toBeGreaterThan(0);
    expect(line(chat.lines, 'answered by requesters')).toBeGreaterThan(0);
    expect(line(chat.lines, 'unanswered')).toBeGreaterThan(0);
    expect(line(chat.lines, 'answered by you')).toBe(0);
    expect(line(chat.lines, 'hours waiting for answers')).toBeGreaterThan(0);
    expect(line(chat.lines, 'acts')).toBe(0);
    const none = proof('no-questions');
    expect(line(none.lines, 'questions asked')).toBe(0);
    expect(line(none.lines, 'picked up while waiting')).toBe(0);
    expect(line(chat.lines, 'cost per good merge')).toBeLessThan(line(none.lines, 'cost per good merge'));
  });

  test('asking costs lead time against no-questions', () => {
    expect(meanLead('ask-chat')).toBeGreaterThan(meanLead('no-questions'));
  });

  test('ask-tracker needs the player: left alone every question runs out, and answered by hand it is answered', () => {
    const alone = proof('ask-tracker');
    expect(line(alone.lines, 'questions asked')).toBeGreaterThan(0);
    expect(line(alone.lines, 'answered by you')).toBe(0);
    expect(line(alone.lines, 'unanswered')).toBeGreaterThan(0);
    const handled = proof('ask-tracker', handBot, 30);
    expect(handled.replayMatches).toBe(true);
    expect(line(handled.lines, 'answered by you')).toBeGreaterThan(0);
    expect(line(handled.lines, 'answered by requesters')).toBe(0);
  });
});
