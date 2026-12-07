import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { apply, refusal, type ActArgs, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { NEEDS } from '../../src/engine/market';
import { play } from '../../src/engine/play';
import { REASONS, type Reason } from '../../src/engine/reasons';
import { whyReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import type { World } from '../../src/engine/world';

const LISTED: readonly string[] = Object.values(REASONS);
const layout = (name: string) => LAYOUTS.find(l => l.name === name)!;
const act = (name: string, args: ActArgs = {}): Command => ({ type: 'act', act: name, args });

function started(name: string, days = 0, bot = 'idle'): Run {
  const run = new Run(RULES, 1);
  for (const command of layout(name).inputs) expect(run.submit(command)).toBe(true);
  const policy = BOTS.find(b => b.name === bot)!.start();
  while (run.world.t < days * CLOCK.minutesPerDay && run.world.ended === null) {
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }
  return run;
}

/** Every way to name something an act could take, found by scanning the world and not by the offers' own order. */
function everyWay(world: World): ActArgs[] {
  const items = [...world.items.keys()];
  const incidents = [...world.production.incidents.keys()];
  const ways: ActArgs[] = [{}];
  for (let need = -1; need <= NEEDS; need++) ways.push({ need });
  for (const [part, station] of world.stations) {
    ways.push({ part });
    for (const item of items) {
      ways.push({ item, part });
      for (const port of station.row.ports) ways.push({ item, part, port: port.name });
    }
  }
  for (const item of items) ways.push({ item });
  for (const incident of incidents) ways.push({ incident });
  return ways;
}

describe('the list of reasons', () => {
  test('every reason is one lowercase clause with no full stop and is listed once', () => {
    expect(new Set(LISTED).size).toBe(LISTED.length);
    for (const reason of LISTED) expect(reason).toMatch(/^[a-z][a-z ]*[a-z]$/);
  });
});

describe('a refused command', () => {
  const refused: readonly [string, string, Command, Reason][] = [
    ['empty', 'an unknown kind', { type: 'place', kind: 'nothing', x: 0, y: 0 }, REASONS.noSuchKind],
    ['empty', 'a start the table lacks', { type: 'start', name: 'huge' }, REASONS.noSuchStart],
    ['prompt-deploy', 'a start once the layout is built', { type: 'start', name: 'lean' }, REASONS.runStarted],
    ['empty', 'a place that is not a point', { type: 'place', kind: 'worker mid', x: NaN, y: 0 }, REASONS.notAPlace],
    ['empty', 'a part the company has not unlocked', { type: 'place', kind: 'support desk', x: 0, y: 0 }, REASONS.notUnlocked],
    ['empty', 'moving a part that is not placed', { type: 'move', id: 9, x: 0, y: 0 }, REASONS.noSuchPart],
    ['empty', 'removing a part that is not placed', { type: 'remove', id: 9 }, REASONS.noSuchPart],
    ['prompt-deploy', 'a wire between ports that carry different things', { type: 'wire', from: 1, fromPort: 'done', to: 3, toPort: 'in' }, REASONS.portsDiffer],
    ['prompt-deploy', 'a wire already drawn', { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' }, REASONS.wireDrawn],
    ['prompt-deploy', 'a wire from a port the part lacks', { type: 'wire', from: 1, fromPort: 'nowhere', to: 2, toPort: 'in' }, REASONS.noSuchOutput],
    ['prompt-deploy', 'taking away a wire that is not there', { type: 'unwire', id: 99 }, REASONS.noSuchWire],
    ['prompt-deploy', 'a rule that does not exist', { type: 'rule', id: 1, port: 'done', rule: 'never' as 'first free' }, REASONS.noSuchRule],
    ['prompt-deploy', 'a rule an output already has', { type: 'rule', id: 1, port: 'done', rule: 'first free' }, REASONS.ruleAlreadySo],
    ['prompt-deploy', 'a condition that asks about no known fact', { type: 'condition', id: 1, condition: { fact: 'colour', test: 'below', value: 1 } }, REASONS.noSuchFact],
    ['prompt-deploy', 'taking away a tap that is not there', { type: 'untap', id: 4 }, REASONS.noSuchTap],
    ['prompt-deploy', 'a setting the part lacks', { type: 'set', id: 1, setting: 'colour', value: 1 }, REASONS.noSuchSetting],
    ['prompt-deploy', 'a price off the grid', { type: 'price', value: 1.5 }, REASONS.priceOffGrid],
    ['prompt-deploy', 'a price that is already the price', { type: 'price', value: 20 }, REASONS.priceAlreadySo],
    ['prompt-deploy', 'pinning traffic to a number that is no count', { type: 'traffic', users: -1 }, REASONS.usersNotCount],
    ['prompt-deploy', 'an outage in the past', { type: 'outage', from: 0, minutes: 0 }, REASONS.outageNotAhead],
    ['prompt-deploy', 'a tank that does not exist', { type: 'fund', tank: 'part' as 'root', amount: 5 }, REASONS.noSuchTank],
    ['prompt-deploy', 'funding with nothing', { type: 'fund', tank: 'root', amount: 0 }, REASONS.amountNotPositive],
    ['prompt-deploy', 'switching the deck to where it is', { type: 'deck', dealt: true }, REASONS.deckAlreadySo],
    ['prompt-deploy', 'an act that does not exist', act('juggle'), REASONS.noSuchAct],
    ['prompt-deploy', 'an act on an item that is not held', act('merge', { item: 99 }), REASONS.notHeld],
  ];

  for (const [name, what, command, reason] of refused) {
    test(`${what} names its reason and changes nothing`, () => {
      const run = started(name);
      const events = run.world.log.events.length;
      expect(refusal(run.world, command)).toBe(reason);
      expect(apply(run.world, command)).toBe(false);
      expect(run.submit(command)).toBe(false);
      expect(run.world.log.events.length).toBe(events);
    });
  }

  test('a raise while a round is open is refused for that', () => {
    const run = started('prompt-deploy');
    expect(run.submit({ type: 'raise' })).toBe(true);
    expect(refusal(run.world, { type: 'raise' })).toBe(REASONS.roundOpen);
  });

  test('anything is refused once the run has ended, for that reason', () => {
    const run = started('prompt-deploy');
    run.world.ended = 'out of cash' as never;
    for (const command of [act('write ticket'), { type: 'place', kind: 'worker mid', x: 0, y: 0 } satisfies Command]) {
      expect(refusal(run.world, command)).toBe(REASONS.runEnded);
      expect(apply(run.world, command)).toBe(false);
    }
  });

  test('a command is taken exactly when it has no reason', () => {
    const run = started('prompt-deploy');
    for (const command of [act('write ticket'), { type: 'set', id: 1, setting: 'tank', value: 25 } satisfies Command, { type: 'price', value: 30 } satisfies Command]) {
      expect(refusal(run.world, command)).toBeNull();
      expect(run.submit(command)).toBe(true);
    }
    expect(refusal(run.world, { type: 'price', value: 30 })).toBe(REASONS.priceAlreadySo);
  });
});

describe('what is possible now', () => {
  test('on an empty board every act but write ticket says why not', () => {
    const run = started('empty');
    const why = Object.fromEntries(whyReadings(run.world).map(r => [r.act, r]));
    expect(why['write ticket']).toEqual({ act: 'write ticket', possible: true, reason: null });
    expect(why.deploy!.reason).toBe(REASONS.noDeployPart);
    expect(why.prompt!.reason).toBe(REASONS.noWorkerPlaced);
    expect(why.merge!.reason).toBe(REASONS.noChangeHeld);
    expect(why['move item']!.reason).toBe(REASONS.nothingHeld);
    expect(why.respond!.reason).toBe(REASONS.noIncident);
    expect(why['improve template']!.reason).toBe(REASONS.noTemplate);
    expect(why['write scenario']!.reason).toBe(REASONS.noScenarioPart);
  });

  test('a worker with a free place makes prompt possible and a busy one does not', () => {
    const run = started('prompt-deploy');
    expect(whyReadings(run.world).find(r => r.act === 'prompt')!.possible).toBe(true);
    expect(run.submit(act('prompt', { part: 1 }))).toBe(true);
    while (run.world.stations.get(1)!.work.length === 0) run.step();
    expect(whyReadings(run.world).find(r => r.act === 'prompt')).toEqual({ act: 'prompt', possible: false, reason: REASONS.noFreeWorker });
  });

  test('an act waiting in the hand does not make the thing it names impossible', () => {
    const run = started('prompt-deploy');
    expect(run.submit(act('write ticket'))).toBe(true);
    while (run.world.hand.desk.length === 0) run.step();
    const ticket = run.world.hand.desk[0]!;
    expect(run.submit(act('move item', { item: ticket, part: 1, port: 'tickets' }))).toBe(true);
    expect(whyReadings(run.world).find(r => r.act === 'move item')!.possible).toBe(true);
  });

  // The readings and the checks cannot disagree: an act is possible exactly when some way of naming its subject is not refused.
  const cases: readonly [string, number, string][] = [
    ['empty', 3, 'idle'],
    ['prompt-deploy', 1, 'idle'],
    ['prompt-deploy', 20, 'hand'],
    ['loop', 20, 'scribe'],
    ['live', 40, 'on-call'],
    ['live-responder', 60, 'hand'],
    ['unwired', 10, 'hand'],
  ];
  for (const [name, days, bot] of cases) {
    test(`on ${name} after ${days} days with ${bot}, possible and refused agree for every act and every way`, () => {
      const { world } = started(name, days, bot);
      const ways = everyWay(world);
      for (const reading of whyReadings(world)) {
        const found = world.rules.acts.get(reading.act)!;
        const accepted = ways.some(args => found.refuses(world, args) === null);
        expect(`${reading.act} ${reading.possible}`).toBe(`${reading.act} ${accepted}`);
        if (reading.possible) expect(reading.reason).toBeNull();
        else expect(LISTED).toContain(reading.reason as string);
      }
    });
  }
});

describe('a dropped act', () => {
  test('keeps the reason it was dropped for', () => {
    const run = started('prompt-deploy');
    expect(run.submit(act('write ticket'))).toBe(true);
    while (run.world.hand.desk.length === 0) run.step();
    const ticket = run.world.hand.desk[0]!;
    const give = act('move item', { item: ticket, part: 1, port: 'tickets' });
    expect(run.submit(give)).toBe(true);
    expect(run.submit(give)).toBe(true);
    for (let i = 0; i < 2 * CLOCK.minutesPerDay; i++) run.step();
    const dropped = run.world.log.events.filter(e => e.kind === 'act dropped');
    expect(dropped.length).toBe(1);
    expect(dropped[0]!.data.reason).toBe(REASONS.notHeld);
  });
});

describe('bun run play --why', () => {
  const last = (lines: string[]) => lines[lines.length - 1];
  const options = (name: string, why?: string) => ({ layout: layout(name), bot: BOTS.find(b => b.name === 'idle')!, days: 1, seed: 1, why });

  test('an act that cannot happen says why', () => {
    expect(last(play(RULES, options('empty', 'deploy')).lines)).toBe(`why deploy: ${REASONS.noDeployPart}`);
  });

  test('an act that can happen says possible', () => {
    expect(last(play(RULES, options('prompt-deploy', 'prompt')).lines)).toBe('why prompt: possible');
  });

  test('the other lines are those a run prints without it, and the replay still matches', () => {
    const plain = play(RULES, options('prompt-deploy'));
    const asked = play(RULES, options('prompt-deploy', 'prompt'));
    expect(asked.lines.slice(0, -1)).toEqual(plain.lines);
    expect(asked.replayMatches).toBe(true);
  });
});
