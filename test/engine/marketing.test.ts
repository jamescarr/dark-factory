import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { parseCommand, type Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { MARKETING, WRITERS } from '../../src/engine/marketing';
import { play } from '../../src/engine/play';
import { readings } from '../../src/engine/readings';
import { parseSave, restore, Run } from '../../src/engine/run';
import { REPUTATION } from '../../src/engine/systems/reputation';
import { openRun } from '../open';

const DAY = CLOCK.minutesPerDay;
const MONTH = CLOCK.daysPerMonth * DAY;

const read = (run: Run) => Object.fromEntries(readings(run.world).map(r => [r.key, r.value]));
const events = (run: Run, kind: string) => run.world.log.events.filter(e => e.kind === kind);
const runTo = (run: Run, t: number) => {
  while (run.world.t < t && run.world.ended === null) run.step();
};
const send = (run: Run, ...commands: Command[]) => {
  for (const c of commands) expect(run.submit(c)).toBe(true);
};

/** A run of a layout with the deck off, so only the player's own inputs move awareness and reputation. */
function layoutRun(name: string, seed = 1, ...more: Command[]): Run {
  const run = openRun(new Run(RULES, seed));
  send(run, { type: 'deck', dealt: false }, ...LAYOUTS.find(l => l.name === name)!.inputs, ...more);
  return run;
}

const months = (run: Run): number[] => String(read(run)['awareness by month']).split(', ').map(Number);

describe('the marketing inputs', () => {
  test('a budget off its grid, out of range or unchanged is refused, and a refusal is not saved', () => {
    const run = new Run(RULES, 1);
    const budget = (value: number): Command => ({ type: 'marketing', value });
    for (const value of [MARKETING.step / 2, -MARKETING.step, MARKETING.max + MARKETING.step, Number.NaN, MARKETING.value]) {
      expect(run.submit(budget(value))).toBe(false);
    }
    expect(run.inputs).toHaveLength(0);
    expect(run.submit(budget(250))).toBe(true);
    expect(run.world.marketing.budget).toBe(250);
    expect(run.submit(budget(250))).toBe(false);
    expect(read(run)['marketing budget']).toBe(250);
  });

  test('a tier that does not exist or is already the one writing is refused', () => {
    const run = new Run(RULES, 1);
    expect(run.submit({ type: 'writer', tier: 'bargain' })).toBe(false);
    expect(run.submit({ type: 'writer', tier: WRITERS[0]!.name })).toBe(false);
    expect(run.submit({ type: 'writer', tier: 'top' })).toBe(true);
    expect(read(run)['marketing writer']).toBe('top');
  });

  test('both survive a save, a replay and the parser, and a malformed one is dropped', () => {
    const run = layoutRun('ship-misfit');
    send(run, { type: 'marketing', value: 200 }, { type: 'writer', tier: 'mid' });
    runTo(run, 40 * DAY);
    send(run, { type: 'marketing', value: 50 });
    runTo(run, 70 * DAY);
    const again = restore(RULES, parseSave(JSON.stringify(run.save()))!)!;
    expect(again.digest).toBe(run.digest);
    expect(again.world.marketing).toEqual({ budget: 50, writer: 'mid' });
    expect(parseCommand({ type: 'marketing', value: 'a lot' })).toBeNull();
    expect(parseCommand({ type: 'writer', tier: 3 })).toBeNull();
  });
});

describe('awareness fades', () => {
  // `ship-misfit` ships one feature no segment needs, so awareness has nowhere to go but away. Eight
  // months is as far as the company's cash lasts with some spend on top of its overhead.
  const QUIET = 8;
  const quiet = () => {
    const run = layoutRun('ship-misfit');
    runTo(run, QUIET * MONTH);
    return months(run);
  };

  test('with no spend it peaks and then falls', () => {
    const by = quiet();
    expect(by).toHaveLength(QUIET);
    const peak = Math.max(...by);
    expect(by.indexOf(peak)).toBeGreaterThan(0);
    expect(by.indexOf(peak)).toBeLessThan(by.length - 1);
    expect(by.at(-1)!).toBeLessThan(peak);
    expect(by.at(-1)!).toBeLessThan(by.at(-2)!);
  });

  test('spend holds it up, and the same spend a second time buys less than the first', () => {
    const at = (value: number, days: number) => {
      const run = layoutRun('ship-misfit', 1, ...(value > 0 ? [{ type: 'marketing', value } as const] : []));
      runTo(run, days * DAY);
      return run;
    };
    const none = months(at(0, QUIET * CLOCK.daysPerMonth));
    const held = months(at(500, QUIET * CLOCK.daysPerMonth));
    expect(held.at(-1)!).toBeGreaterThan(none.at(-1)!);
    expect(Math.max(...held.slice(-3))).toBeGreaterThan(Math.max(...none));
    const aware = (value: number) => read(at(value, 3)).aware as number;
    const [a0, a1, a2] = [aware(0), aware(500), aware(1000)];
    expect(a1).toBeGreaterThan(a0);
    expect(a2).toBeGreaterThan(a1);
    expect(a2 - a1).toBeLessThan(a1 - a0);
  });

  test('a tier with more pull buys more awareness for the same budget', () => {
    const aware = (tier: string) => {
      const run = layoutRun('ship-misfit', 1, { type: 'marketing', value: 500 });
      if (tier !== 'cheap') send(run, { type: 'writer', tier });
      runTo(run, 3 * DAY);
      return read(run).aware as number;
    };
    expect(aware('mid')).toBeGreaterThan(aware('cheap'));
    expect(aware('top')).toBeGreaterThan(aware('mid'));
  });
});

describe('marketing is billed', () => {
  test('a day bills a thirtieth of the budget and the tier’s writing on the marketing account, and nothing is billed at a budget of 0', () => {
    const run = layoutRun('empty', 1, { type: 'marketing', value: 200 }, { type: 'writer', tier: 'mid' });
    runTo(run, 90 * DAY);
    const bills = events(run, 'cost').filter(e => e.data.account === 'marketing' && e.data.source === 'marketing');
    expect(bills).toHaveLength(90);
    const mid = WRITERS.find(w => w.name === 'mid')!;
    for (const bill of bills) expect(bill.data.amount).toBeCloseTo((200 + mid.writing) / CLOCK.daysPerMonth, 9);
    expect(read(run)['marketing spend']).toBeCloseTo(3 * (200 + mid.writing), 6);

    const idle = layoutRun('empty');
    runTo(idle, 90 * DAY);
    expect(read(idle)['marketing spend']).toBe(0);
    expect(events(idle, 'cost').filter(e => e.data.account === 'marketing')).toEqual([]);
  });
});

describe('the writing tier', () => {
  const missteps = (tier: string, seed: number) => {
    // An empty factory with its reputation at full, so a misstep is the only thing that moves it.
    const run = layoutRun('empty', seed, { type: 'marketing', value: 100 });
    if (tier !== 'cheap') send(run, { type: 'writer', tier });
    runTo(run, 8 * MONTH);
    return { run, months: events(run, 'marketing').filter(e => e.data.op === 'misstep').map(e => e.data.month as number) };
  };
  const seeds = [1, 2, 3, 4, 5, 6];

  test('the cheap tier sometimes costs reputation, the top tier never does, and a better tier never has a month the cheaper one lacks', () => {
    let cheap = 0;
    for (const seed of seeds) {
      const low = missteps('cheap', seed).months;
      const mid = missteps('mid', seed).months;
      cheap += low.length;
      for (const month of mid) expect(low).toContain(month);
      expect(missteps('top', seed).months).toEqual([]);
    }
    expect(cheap).toBeGreaterThan(0);
  }, 60000);

  test('a misstep takes its fall off reputation the minute it lands and is announced as a reputation event', () => {
    const seed = seeds.find(s => missteps('cheap', s).months.length > 0)!;
    const { run, months: hit } = missteps('cheap', seed);
    const misstep = events(run, 'marketing').find(e => e.data.op === 'misstep')!;
    expect(misstep.t).toBe((hit[0]! + 1) * MONTH - 1);
    const heard = events(run, 'reputation').find(e => e.t === misstep.t)!;
    expect(heard.data).toEqual({ value: 1 - REPUTATION.misstepFall, outage: 0 });
    expect(read(run)['marketing missteps']).toBe(hit.length);
  }, 60000);

  test('no spend, no work, and no misstep, on any tier', () => {
    for (const tier of ['cheap', 'mid', 'top']) {
      const run = layoutRun('empty');
      if (tier !== 'cheap') send(run, { type: 'writer', tier });
      runTo(run, 8 * MONTH);
      expect(events(run, 'marketing').filter(e => e.data.op === 'misstep')).toEqual([]);
    }
  });
});

describe('the marketer', () => {
  test('spends on ship-fit, keeps more people aware than the idle bot, and replays', () => {
    const layout = LAYOUTS.find(l => l.name === 'ship-fit')!;
    const run = (name: string) => play(RULES, { layout, bot: BOTS.find(b => b.name === name)!, days: 360, seed: 1 });
    const value = (lines: readonly string[], key: string) => lines.find(l => l.startsWith(`${key}: `))!.slice(key.length + 2);
    const marketer = run('marketer');
    const idle = run('idle');
    expect(marketer.replayMatches).toBe(true);
    expect(Number(value(marketer.lines, 'marketing spend'))).toBeGreaterThan(0);
    expect(value(idle.lines, 'marketing spend')).toBe('0');
    const last = (lines: readonly string[]) => Number(value(lines, 'awareness by month').split(', ').at(-1));
    expect(last(marketer.lines)).toBeGreaterThan(last(idle.lines));
  }, 60000);
});
