import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { LAYOUTS } from '../../src/engine/layouts';
import { longestDarkRun } from '../../src/engine/hand';
import { parseSeeds, play, playSeeds, runOne } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { openRun } from '../open';
import { ledgerSystem, LEDGER } from '../../src/engine/systems/ledger';
import { sell } from './fixture';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

const empty = LAYOUTS.find(l => l.name === 'empty')!;
const bot = (name: string) => BOTS.find(b => b.name === name)!;
const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const sells = (run: Run, amount: number) => {
  expect(run.submit({ type: 'act', act: 'sell', args: { amount } })).toBe(true);
  run.step();
};

/** The summary of one run as a map, and the run's seed lines from `playSeeds` as text. */
const summary = (lines: readonly string[]) => Object.fromEntries(lines.map(l => [l.slice(0, l.indexOf(': ')), l.slice(l.indexOf(': ') + 2)]));
const seedLines = (name: string, days: number, from: number, to: number) =>
  playSeeds(RULES, { layout: empty, bot: bot(name), days, seeds: { from, to } }).lines.filter(l => l.startsWith('seed '));
const dayOfEnd = (line: string) => Number(/ on day (\d+),/.exec(line)![1]);

describe('write ticket names a need', () => {
  const written = (args: Record<string, number | string>) => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit({ type: 'act', act: 'write ticket', args })).toBe(true);
    runTo(run, 31);
    const [id] = run.world.hand.desk;
    return { run, ticket: run.world.items.get(id!)! };
  };

  test('the ticket answers that need, and the event of the act says so', () => {
    const { run, ticket } = written({ need: 3 });
    expect(ticket).toMatchObject({ type: 'ticket', need: 3 });
    const event = run.world.log.events.find(e => e.kind === 'ticket written')!;
    expect(event.data.need).toBe(3);
  });

  test('with no need the ticket answers none, as it always did', () => {
    const { run, ticket } = written({});
    expect('need' in ticket).toBe(false);
    expect('need' in run.world.log.events.find(e => e.kind === 'ticket written')!.data).toBe(false);
  });

  test('a need that does not exist refuses the act, and the refusal is not saved', () => {
    const run = new Run(RULES, 1);
    for (const need of [8, -1, 1.5, '3']) {
      expect(run.submit({ type: 'act', act: 'write ticket', args: { need } })).toBe(false);
    }
    expect(run.inputs).toHaveLength(0);
  });

  test('the need survives a hand prompt into the change the run makes', () => {
    const run = openRun(new Run(RULES, 1));
    expect(run.submit({ type: 'place', kind: 'worker mid', x: 0, y: 0 })).toBe(true);
    expect(run.submit({ type: 'act', act: 'write ticket', args: { need: 5 } })).toBe(true);
    runTo(run, 31);
    const [id] = run.world.hand.desk;
    expect(run.submit({ type: 'act', act: 'prompt', args: { item: id!, part: 1 } })).toBe(true);
    runTo(run, 31 + 20 + 60);
    expect(run.world.items.get(id!)).toMatchObject({ type: 'change', need: 5 });
  });
});

describe('first month in profit', () => {
  const rules = (overheadPerMonth: number) =>
    makeRules({ parts: [], systems: [ledgerSystem({ ...LEDGER, cash: 100000, overheadPerMonth, tokenCredit: 0, cloudCredit: 0, ciCredit: 0 })], acts: [sell] });

  test('is none until a whole month has passed, however much came in', () => {
    const run = openRun(new Run(rules(100), 1));
    sells(run, 500);
    runTo(run, MONTH - 1);
    expect(read(run)['first month in profit']).toBe('none');
    runTo(run, MONTH + 1);
    expect(read(run)['first month in profit']).toBe(1);
  });

  test('names the first month whose revenue covered its cash out, counted from 1, and keeps it', () => {
    const run = openRun(new Run(rules(100), 1));
    sells(run, 50);
    runTo(run, MONTH + 1);
    expect(read(run)['first month in profit']).toBe('none');
    sells(run, 100);
    runTo(run, 2 * MONTH + 1);
    expect(read(run)['first month in profit']).toBe(2);
    sells(run, 10000);
    runTo(run, 3 * MONTH + 1);
    expect(read(run)['first month in profit']).toBe(2);
  });

  test('a month with no revenue is never in profit, even with nothing out', () => {
    const run = openRun(new Run(rules(0), 1));
    runTo(run, 2 * MONTH + 1);
    expect(read(run)['first month in profit']).toBe('none');
  });

  test('tokens funded into a tank are cash out in the month they were funded', () => {
    const run = openRun(new Run(rules(100), 1));
    sells(run, 150);
    expect(run.submit({ type: 'fund', tank: 'root', amount: 100 })).toBe(true);
    runTo(run, MONTH + 1);
    expect(read(run)['burn by month']).toBe('200, 3');
    expect(read(run)['first month in profit']).toBe('none');
  });
});

describe('--seeds', () => {
  test('a range is two whole numbers, the first no greater than the second', () => {
    expect(parseSeeds('1-5')).toEqual({ from: 1, to: 5 });
    expect(parseSeeds('3-3')).toEqual({ from: 3, to: 3 });
    for (const bad of ['5-1', '1', '1-', '-5', 'a-b', '1-2-3', '1.5-3', '']) expect(parseSeeds(bad)).toBeNull();
  });

  test('each seed of a range reports what play reports for that seed', () => {
    const lines = playSeeds(RULES, { layout: empty, bot: bot('never-ships'), days: 720, seeds: { from: 2, to: 3 } }).lines;
    expect(lines.slice(0, 3)).toEqual(['layout: empty', 'bot: never-ships', 'seeds: 2-3']);
    for (const seed of [2, 3]) {
      const one = summary(play(RULES, { layout: empty, bot: bot('never-ships'), days: 720, seed }).lines);
      const line = lines.find(l => l.startsWith(`seed ${seed}:`))!;
      expect(line).toBe(
        `seed ${seed}: ${one.ended} on day ${one.day}, first month in profit: ${one['first month in profit']}, longest run of dark days: ${one['dark days in a row']}, parts unlocked: ${one['parts unlocked']}`,
      );
    }
  });

  test('the digest of a range changes with the bot and the replay matches', () => {
    const run = (name: string) => playSeeds(RULES, { layout: empty, bot: bot(name), days: 40, seeds: { from: 1, to: 2 } });
    const idle = run('idle');
    expect(idle.replayMatches).toBe(true);
    expect(idle.lines.at(-1)).toBe('replay: match');
    expect(run('scribe').lines.at(-2)).not.toBe(idle.lines.at(-2));
  });
});

describe('the bots prove the arc on seeds 1 to 5', () => {
  test('never-ships runs out of cash on overhead alone, every seed', () => {
    const lines = seedLines('never-ships', 720, 1, 5);
    expect(lines).toHaveLength(5);
    for (const line of lines) expect(line).toMatch(/: out of cash on day \d+, first month in profit: none,/);
  }, 60000);

  test('overbuilt, which rents the whole shelf on day 0 and ships nothing, runs out of cash at least 60 days before never-ships, every seed', () => {
    const never = seedLines('never-ships', 720, 1, 5).map(dayOfEnd);
    const over = seedLines('overbuilt', 720, 1, 5);
    expect(over).toHaveLength(5);
    over.forEach((line, i) => {
      expect(line).toMatch(/: out of cash on day \d+, first month in profit: none,/);
      expect(never[i]! - dayOfEnd(line)).toBeGreaterThanOrEqual(60);
    });
  }, 120000);

  test('ships-misfit ships what nobody needs, gets no subscribers, and runs out of cash on a later day, every seed', () => {
    const never = seedLines('never-ships', 720, 1, 5).map(dayOfEnd);
    const misfit = seedLines('ships-misfit', 720, 1, 5);
    expect(misfit).toHaveLength(5);
    misfit.forEach((line, i) => {
      expect(line).toMatch(/: out of cash on day \d+, first month in profit: none,/);
      expect(dayOfEnd(line)).toBeGreaterThan(never[i]!);
    });
    const one = summary(play(RULES, { layout: empty, bot: bot('ships-misfit'), days: 720, seed: 1 }).lines);
    expect(Number(one.features)).toBeGreaterThan(0);
    expect(one.subscribers).toBe('0');
  }, 60000);

  test('ships-fit is alive on day 720 with a month where revenue covered burn, at least 100 subscribers and at least one dark day, every seed', () => {
    for (let seed = 1; seed <= 5; seed++) {
      const { run } = runOne(RULES, { layout: empty, bot: bot('ships-fit'), days: 720, seed });
      const out = read(run);
      expect(run.world.ended).toBeNull();
      expect(out['first month in profit']).not.toBe('none');
      expect(Number(out.subscribers)).toBeGreaterThanOrEqual(100);
      expect(longestDarkRun(run.world)).toBeGreaterThanOrEqual(1);
      expect(Number.parseInt(String(out['parts unlocked']), 10)).toBeGreaterThan(4);
    }
  }, 300000);

  test('ships-fit buys each part after its first three only once the month\'s revenue covers the rent of the board with it on, and so adds monitoring through a threshold to hold deploy, a fuel stop on the worker, and holdout scenarios before merge', () => {
    const run = new Run(RULES, 1);
    const policy = bot('ships-fit').start();
    let bought = 0;
    while (run.world.t < 360 * DAY && run.world.ended === null) {
      const commands = policy(run.world);
      const placed = commands.flatMap(command => (command.type === 'place' ? [command.kind] : []));
      if (placed.length > 0 && run.world.parts.size > 0) {
        bought += 1;
        let subscribers = 0;
        for (const count of run.world.production.subscribers.values()) subscribers += count;
        const board = [...run.world.parts.values()].map(part => part.kind);
        const rent = [...board, ...placed].reduce((sum, kind) => sum + RULES.parts.get(kind)!.rent, 0);
        expect(subscribers * run.world.price).toBeGreaterThanOrEqual(rent);
      }
      for (const command of commands) run.submit(command);
      run.step();
    }
    expect(bought).toBeGreaterThanOrEqual(5);
    const { world } = run;
    const kinds = new Map([...world.parts.values()].map(part => [part.kind, part.id]));
    const wired = (from: string, fromPort: string, to: string, toPort: string) =>
      [...world.wires.values()].some(w => w.from === kinds.get(from) && w.fromPort === fromPort && w.to === kinds.get(to) && w.toPort === toPort);
    expect(wired('monitoring', 'alert', 'threshold', 'in')).toBe(true);
    expect(wired('threshold', 'out', 'deploy', 'hold')).toBe(true);
    expect(wired('fuel stop', 'stop', 'worker cheap', 'hold')).toBe(true);
    expect(wired('review', 'done', 'holdout scenarios', 'in')).toBe(true);
    expect(wired('holdout scenarios', 'done', 'merge', 'in')).toBe(true);
    expect(wired('holdout scenarios', 'failed', 'worker cheap', 'rework')).toBe(true);
    expect(wired('review', 'done', 'merge', 'in')).toBe(false);
    expect(Number(read(run)['minutes held'])).toBeGreaterThan(0);
  }, 60000);

  test('ships-fit gets there by deploying, and by incidents closing with a responder, and its save replays', () => {
    const { lines, replayMatches } = play(RULES, { layout: empty, bot: bot('ships-fit'), days: 360, seed: 1 });
    const out = summary(lines);
    expect(replayMatches).toBe(true);
    expect(out.ended).toBe('no');
    expect(Number(out.deploys)).toBeGreaterThan(0);
    expect(Number(out.subscribers)).toBeGreaterThan(0);
    expect(Number(out['incidents closed'])).toBeGreaterThan(0);
    expect(Number(out['stages by responder'])).toBeGreaterThan(0);
    expect(Number(out['response tokens'])).toBeGreaterThan(0);
    expect(out['incidents waiting for a hand']).toBe('0');
  }, 60000);

  test('ships-fit builds from collected requests: collector and support desk into refinement, a tracker connector that asks, an error budget holding refinement, a doc gardener, marketing and a launch', () => {
    const run = new Run(RULES, 1);
    const policy = bot('ships-fit').start();
    while (run.world.t < 360 * DAY && run.world.ended === null) {
      for (const command of policy(run.world)) run.submit(command);
      run.step();
    }
    const { world } = run;
    const kinds = new Map([...world.parts.values()].map(part => [part.kind, part.id]));
    const wired = (from: string, fromPort: string, to: string, toPort: string) =>
      [...world.wires.values()].some(w => w.from === kinds.get(from) && w.fromPort === fromPort && w.to === kinds.get(to) && w.toPort === toPort);
    expect(wired('feedback collector', 'requests', 'refinement', 'requests')).toBe(true);
    expect(wired('support desk', 'done', 'refinement', 'requests')).toBe(true);
    expect(wired('tracker connector', 'tools', 'worker cheap', 'tools')).toBe(true);
    expect(wired('error budget', 'spent', 'refinement', 'hold')).toBe(true);
    expect(wired('doc gardener', 'done', 'unit tests', 'in')).toBe(true);
    const out = read(run);
    for (const key of ['requests', 'pulled by workers', 'questions asked', 'answered by you', 'launches', 'marketing spend']) {
      expect(Number(out[key])).toBeGreaterThan(0);
    }
    expect(world.marketing.budget).toBeGreaterThan(0);
  }, 60000);

  test('the clicker on prompt-deploy is alive on day 120 with its incidents per month rising, every seed', () => {
    const layout = LAYOUTS.find(l => l.name === 'prompt-deploy')!;
    for (let seed = 1; seed <= 5; seed++) {
      const out = summary(play(RULES, { layout, bot: bot('clicker'), days: 120, seed }).lines);
      expect(out.ended).toBe('no');
      const months = out['incidents by month']!.split(', ').map(Number);
      expect(months).toHaveLength(4);
      months.forEach((count, i) => {
        if (i > 0) expect(count).toBeGreaterThan(months[i - 1]!);
      });
    }
  }, 60000);
});
