import { describe, expect, test } from 'bun:test';
import { ACTS } from '../../src/engine/acts';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { DECK } from '../../src/engine/deck';
import { parseCommand, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkOutside, effectRow, opensIncident, type EffectRow, type OutsideRow } from '../../src/engine/outside';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { parseSave, restore, Run } from '../../src/engine/run';
import { openRun } from '../open';
import { SYSTEMS } from '../../src/engine/systems';
import { deckOf } from '../../src/engine/systems/deck';
import { outsideOf } from '../../src/engine/systems/outside';

const DAY = CLOCK.minutesPerDay;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string, op?: string) =>
  run.world.log.events.filter(e => e.kind === kind && (op === undefined || e.data.op === op));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};
const num = (lines: string[], key: string) => Number(lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2));

/** The catalog with the deck replaced by one row that lands every day, and the outside system made for the same row. */
function rulesOf(effect: EffectRow, kind = 'test event') {
  const row: OutsideRow = { kind, perDay: 1, effect };
  return makeRules({
    parts: PARTS,
    systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf([row]) : s.name === 'outside' ? outsideOf([row]) : s)),
    acts: ACTS,
  });
}

/** Builds the board, runs until the first event lands, then switches the deck off so exactly one lands. Returns the run and the minute it landed. */
function landOnce(effect: EffectRow, board: readonly Command[]): { run: Run; landed: number } {
  const run = openRun(new Run(rulesOf(effect), 1));
  send(run, ...board);
  while (events(run, 'outside').length === 0) run.step();
  const landed = events(run, 'outside')[0]!.t;
  send(run, { type: 'deck', dealt: false });
  return { run, landed };
}

const place = (kind: string, x = 0): Command => ({ type: 'place', kind, x, y: 0 });
const set = (id: number, setting: string, value: number): Command => ({ type: 'set', id, setting, value });
const wire = (from: number, fromPort: string, to: number, toPort: string): Command => ({ type: 'wire', from, fromPort, to, toPort });
const feed = (id: number, item: number, count: number, every = 10): Command[] => [
  // Tickets are the fixture's default item; setting it again would be refused.
  ...(item === 0 ? [] : [set(id, 'item', item)]),
  set(id, 'count', count),
  set(id, 'every', every),
  set(id, 'difficulty', 0),
];

describe('the deck lands as incidents', () => {
  const layout = LAYOUTS.find(l => l.name === 'live')!;
  const idle = BOTS.find(b => b.name === 'idle')!;
  const withDeck = play(RULES, { layout, bot: idle, days: 90, seed: 1 });
  const without = play(RULES, { layout, bot: idle, days: 90, seed: 1, deck: false });

  test('a run with the deck has more incidents than the same run without it, and both replay', () => {
    expect(num(withDeck.lines, 'incidents')).toBeGreaterThan(num(without.lines, 'incidents'));
    expect(withDeck.replayMatches && without.replayMatches).toBe(true);
    expect(without.lines).toContain('outside events: 0');
  });

  test('every landing opens exactly one incident, on any board', () => {
    const empty = play(RULES, { layout: LAYOUTS.find(l => l.name === 'empty')!, bot: idle, days: 90, seed: 1 });
    const landed = Number(empty.lines.find(l => l.startsWith('outside events:'))!.split(' ')[2]);
    expect(landed).toBeGreaterThan(0);
    expect(num(empty.lines, 'incidents')).toBe(landed);
    expect(num(empty.lines, 'incidents open')).toBe(landed);
  });

  test('turning the deck off leaves the run otherwise as it was before the first landing', () => {
    const at = (deck: boolean) => {
      const run = openRun(new Run(RULES, 1));
      if (!deck) send(run, { type: 'deck', dealt: false });
      runTo(run, 15 * DAY);
      return run.world.log.events.filter(e => e.kind !== 'deck').length;
    };
    expect(at(true)).toBe(at(false));
  });

  test('the deck switch is refused when it changes nothing, parses, and replays from a save', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit({ type: 'deck', dealt: true })).toBe(false);
    expect(run.submit({ type: 'deck', dealt: false })).toBe(true);
    expect(run.submit({ type: 'deck', dealt: false })).toBe(false);
    expect(parseCommand({ type: 'deck', dealt: false })).toEqual({ type: 'deck', dealt: false });
    expect(parseCommand({ type: 'deck', dealt: 'no' })).toBeNull();
    runTo(run, 40 * DAY);
    expect(read(run)['outside events']).toBe('0');
    const saved = parseSave(JSON.stringify(run.save()));
    expect(restore(RULES, saved!)?.digest).toBe(run.digest);
  });

  test('a changed effect number is a changed save revision', () => {
    const bumped = (fx: EffectRow) => rulesOf({ ...fx, minutes: fx.minutes + 1 }).revision;
    expect(bumped(effectRow({ down: true }))).not.toBe(rulesOf(effectRow({ down: true })).revision);
  });

  test('every row of the deck has an effect that passes its check, or is a market event or a competitor shipping that has none', () => {
    for (const row of DECK) {
      expect(opensIncident(row)).toBe(row.effect !== undefined);
      expect(() => checkOutside(row)).not.toThrow();
    }
  });
});

describe('a provider outage', () => {
  const board = [
    place('fixture'),
    place('fixture'),
    place('worker cheap', 240),
    place('worker mid', 240),
    ...[1, 2].flatMap(id => feed(id, 0, 400, 10)),
    wire(1, 'tickets', 3, 'tickets'),
    wire(2, 'tickets', 4, 'tickets'),
  ];

  test('stops runs on that provider’s workers until it ends, and the others go on', () => {
    const { run, landed } = landOnce(effectRow({ minutes: 720, stopsRuns: true }), board);
    const began = events(run, 'effect', 'began')[0]!;
    const provider = began.data.provider as string;
    const stopped = provider === 'north' ? 3 : 4;
    const other = stopped === 3 ? 4 : 3;
    runTo(run, landed + 3 * DAY);
    const ended = events(run, 'effect', 'ended')[0]!;
    expect(ended.data).toMatchObject({ reason: 'time', minutes: 720 });
    const ranIn = (part: number, from: number, to: number) =>
      events(run, 'run').filter(e => e.data.part === part && e.t >= from && e.t < to).length;
    expect(ranIn(stopped, landed, landed + 720)).toBe(0);
    expect(ranIn(other, landed, landed + 720)).toBeGreaterThan(0);
    expect(ranIn(stopped, landed + 720, landed + 3 * DAY)).toBeGreaterThan(0);
    expect(read(run)['run minutes stalled']).toBeGreaterThan(0);
    expect(read(run)['effects in force']).toBe(0);
  });

  test('refuses a hand prompt on a stopped worker and takes one on another provider’s', () => {
    const { run } = landOnce(effectRow({ minutes: 720, stopsRuns: true }), [place('worker cheap'), place('worker mid', 240)]);
    const stopped = events(run, 'effect', 'began')[0]!.data.provider === 'north' ? 1 : 2;
    send(run, { type: 'act', act: 'write ticket', args: {} });
    while (run.world.hand.desk.length === 0) run.step();
    const ticket = run.world.hand.desk[0]!;
    expect(run.submit({ type: 'act', act: 'prompt', args: { item: ticket, part: stopped } })).toBe(false);
    expect(run.submit({ type: 'act', act: 'prompt', args: { item: ticket, part: 3 - stopped } })).toBe(true);
  });
});

describe('a bad dependency', () => {
  const plant = (unseenBy: string) => effectRow({ plant: { count: 40, field: 'operability', quality: 0.2, unseenBy } });
  const board = (gate: string): Command[] => [
    place('fixture'),
    place('worker cheap', 240),
    place(gate, 480),
    ...feed(1, 0, 400),
    wire(1, 'tickets', 2, 'tickets'),
    wire(2, 'done', 3, 'in'),
  ];

  /** Planted changes the gate named an operability fault in, and planted changes in all. */
  const named = (gate: string, unseenBy: string) => {
    const { run } = landOnce(plant(unseenBy), board(gate));
    runTo(run, 8 * DAY);
    const planted = new Set(events(run, 'run').filter(e => e.data.planted === 'operability').map(e => e.data.id));
    const seen = events(run, 'item', 'caught').filter(e => planted.has(e.data.id) && e.data.operability === true);
    return { planted: planted.size, seen: seen.length, run };
  };

  test('plants a defect that review on the model lens cannot see, and another lens can', () => {
    const blind = named('review', 'model');
    expect(blind.planted).toBeGreaterThan(10);
    expect(blind.seen).toBe(0);
    expect(named('review', 'no such lens').seen).toBeGreaterThan(0);
    expect(named('integration suite', 'model').seen).toBeGreaterThan(0);
    expect(read(blind.run)['planted defects']).toBe(blind.planted);
  });

  test('the planted change really carries the defect, and the effect ends when it has planted all it had', () => {
    const { run } = named('review', 'model');
    for (const e of events(run, 'run').filter(e => e.data.planted === 'operability')) expect(e.data.operability).toBeLessThan(0.5);
    expect(events(run, 'effect', 'ended')[0]!.data.reason).toBe('spent');
  });
});

describe('a traffic spike', () => {
  const board = (users: number): Command[] => [place('production'), { type: 'traffic', users }];
  const spike = effectRow({ minutes: 2880, traffic: 3 });

  test('multiplies traffic while it lasts, and past the headroom it is an outage', () => {
    const { run, landed } = landOnce(spike, board(300));
    expect(read(run).users).toBe(900);
    runTo(run, landed + 2880 + 1);
    expect(read(run)).toMatchObject({ users: 300, 'peak users': 900, 'effects in force': 0 });
    expect(read(run)['outage minutes']).toBeGreaterThanOrEqual(2880);
    expect(read(run)['outage minutes']).toBeLessThan(2880 + 2);
  });

  test('within the headroom nothing goes down', () => {
    const { run, landed } = landOnce(spike, board(100));
    runTo(run, landed + 3 * DAY);
    expect(read(run)).toMatchObject({ 'peak users': 300, 'outage minutes': 0 });
  });
});

describe('an event that lasts until someone responds', () => {
  const certificate = effectRow({ down: true });
  const spend = effectRow({ bill: { account: 'cloud', perDay: 100 } });
  const board = [place('production'), place('monitoring', 240)];

  /** Lets the incident be detected, then has the hand diagnose and mitigate it. */
  const respond = (run: Run) => {
    runTo(run, run.world.t + DAY);
    expect(run.world.production.incidents.get(1)!.stage).toBeGreaterThan(0);
    for (let i = 0; i < 2; i++) send(run, { type: 'act', act: 'respond', args: { incident: 1 } });
  };

  test('an expired certificate keeps production down until the incident is mitigated', () => {
    const left = landOnce(certificate, board);
    runTo(left.run, left.landed + 10 * DAY);
    expect(read(left.run)).toMatchObject({ 'effects in force': 1, 'outage minutes': 10 * DAY });

    const fixed = landOnce(certificate, board);
    respond(fixed.run);
    runTo(fixed.run, fixed.landed + 10 * DAY);
    expect(events(fixed.run, 'effect', 'ended')[0]!.data.reason).toBe('mitigated');
    expect(read(fixed.run)['effects in force']).toBe(0);
    expect(read(fixed.run)['outage minutes']).toBeLessThan(3 * DAY);
  });

  test('a cost spike bills the ledger every day until the incident is mitigated', () => {
    const left = landOnce(spend, board);
    runTo(left.run, left.landed + 10 * DAY);
    const bills = (run: Run) => events(run, 'cost').filter(e => e.data.source === 'test event');
    expect(bills(left.run).length).toBeGreaterThanOrEqual(10);
    expect(read(left.run)['outside costs']).toBe(100 * bills(left.run).length);
    expect(bills(left.run).every(e => e.data.account === 'cloud' && e.data.amount === 100)).toBe(true);

    const fixed = landOnce(spend, board);
    respond(fixed.run);
    runTo(fixed.run, fixed.landed + 10 * DAY);
    expect(bills(fixed.run).length).toBeLessThan(5);
    expect(bills(fixed.run).length).toBeLessThan(bills(left.run).length);
  });
});

describe('an incident an outside event opened', () => {
  test('closes with no defect class to learn and no release to blame', () => {
    const { run } = landOnce(effectRow({ down: true }), [place('production'), place('monitoring', 240), place('postmortem', 480)]);
    runTo(run, run.world.t + DAY);
    for (let i = 0; i < 4; i++) send(run, { type: 'act', act: 'respond', args: { incident: 1 } });
    runTo(run, 10 * DAY);
    expect(events(run, 'incident', 'closed')).toHaveLength(1);
    expect(read(run)).toMatchObject({ 'permanent checks': 0, 'incidents closed': 1 });
    expect(read(run)['change failure rate']).toBe('none');
    expect(read(run)['time to restore']).toBeGreaterThan(0);
  });
});

describe('flaky CI', () => {
  const board: Command[] = [place('fixture'), place('integration suite', 240), ...feed(1, 1, 200, 5), wire(1, 'changes', 2, 'in')];
  const falsePositives = (run: Run) => events(run, 'item', 'caught').filter(e => e.data.falsePositive === true).length;

  test('raises the integration suite’s false positive rate while it lasts', () => {
    const { run } = landOnce(effectRow({ minutes: 4320, flake: { lens: 'integration suite', add: 0.5 } }), board);
    runTo(run, 4 * DAY);
    const control = landOnce(effectRow(), board).run;
    runTo(control, 4 * DAY);
    expect(falsePositives(run)).toBeGreaterThan(falsePositives(control));
    expect(read(run)['bounced while flaky']).toBeGreaterThan(0);
    expect(read(control)['bounced while flaky']).toBe(0);
  });

  test('leaves a lens it does not name alone', () => {
    const { run } = landOnce(effectRow({ minutes: 4320, flake: { lens: 'model', add: 1 } }), board);
    runTo(run, 4 * DAY);
    expect(read(run)['bounced while flaky']).toBe(0);
  });
});

describe('every kind of the deck moves a summary line', () => {
  const kinds: Record<string, { board: Command[]; line: string }> = {
    'bad dependency': {
      board: [place('fixture'), place('worker cheap', 240), ...feed(1, 0, 400), wire(1, 'tickets', 2, 'tickets')],
      line: 'planted defects',
    },
    'cost spike': { board: [], line: 'outside costs' },
    'expired certificate': { board: [place('production')], line: 'outage minutes' },
    'flaky ci': {
      board: [place('fixture'), place('integration suite', 240), ...feed(1, 1, 100, 5), wire(1, 'changes', 2, 'in')],
      line: 'bounced while flaky',
    },
    'provider outage': {
      board: [place('fixture'), place('worker cheap', 240), place('worker mid', 240), ...feed(1, 0, 200, 5), wire(1, 'tickets', 2, 'tickets')],
      line: 'run minutes stalled',
    },
    'traffic spike': { board: [place('production'), { type: 'traffic', users: 50 }], line: 'peak users' },
  };

  test('the six kinds are all here', () => {
    expect(Object.keys(kinds).sort()).toEqual(DECK.filter(opensIncident).map(r => r.kind));
  });

  for (const row of DECK.filter(opensIncident)) {
    test(`${row.kind}`, () => {
      const { board, line } = kinds[row.kind]!;
      const only = (dealt: boolean) => {
        const rules = makeRules({
          parts: PARTS,
          systems: SYSTEMS.map(s => (s.name === 'deck' ? deckOf([{ ...row, perDay: 1 }]) : s.name === 'outside' ? outsideOf([row]) : s)),
          acts: ACTS,
        });
        const run = openRun(new Run(rules, 1));
        send(run, ...board);
        if (!dealt) send(run, { type: 'deck', dealt: false });
        runTo(run, 6 * DAY);
        return read(run)[line] as number;
      };
      expect(only(true)).toBeGreaterThan(only(false));
    });
  }
});

describe('the rows', () => {
  const bad = (fx: Partial<EffectRow>) => () => checkOutside({ kind: 'x', perDay: 0.1, effect: effectRow(fx) });

  test('an effect lasts a whole number of minutes, multiplies traffic by at least 1, and its parts name something', () => {
    expect(bad({ minutes: 10 })).not.toThrow();
    expect(bad({ minutes: -1 })).toThrow('minutes');
    expect(bad({ minutes: 1.5 })).toThrow('minutes');
    expect(bad({ traffic: 0.5 })).toThrow('traffic');
    expect(bad({ bill: { account: 'cloud', perDay: 0 } })).toThrow('bill');
    expect(bad({ flake: { lens: 'x', add: 2 } })).toThrow('flake');
    expect(bad({ plant: { count: 0, field: 'fit', quality: 0.1, unseenBy: 'm' } })).toThrow('plant');
    expect(bad({ plant: { count: 1, field: 'fit', quality: 0.9, unseenBy: 'm' } })).toThrow('defect line');
  });
});
