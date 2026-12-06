import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import type { Command } from '../../src/engine/input';
import { LAYOUTS } from '../../src/engine/layouts';
import { checkRow, partRow } from '../../src/engine/part';
import { PARTS } from '../../src/engine/parts';
import { play } from '../../src/engine/play';
import { readings, seenReadings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { scores, seenScores } from '../../src/engine/scores';
import { GROUPS, SIGHT, sightOf, type Group } from '../../src/engine/sight';

const DAY = CLOCK.minutesPerDay;

const layoutOf = (name: string) => LAYOUTS.find(l => l.name === name)!;
const botOf = (name: string) => BOTS.find(b => b.name === name)!;

/** The sensors, by the group each one reports. */
const SENSORS: Readonly<Record<Group, string>> = { health: 'monitoring', delivery: 'metrics', market: 'analytics', spend: 'cost meter' };

const place = (kind: string, i: number): Command => ({ type: 'place', kind, x: 1200 + 240 * i, y: 400 });

/** A run of a layout with the bot, sensors placed after the layout's own parts. */
function runOf(layout: string, bot: string, days: number, sensors: readonly string[] = [], seed = 1): Run {
  const run = new Run(RULES, seed);
  for (const command of layoutOf(layout).inputs) expect(run.submit(command)).toBe(true);
  sensors.forEach((kind, i) => expect(run.submit(place(kind, i))).toBe(true));
  const policy = botOf(bot).start();
  while (run.world.t < days * DAY && run.world.ended === null) {
    for (const command of policy(run.world)) run.submit(command);
    run.step();
  }
  return run;
}

const keysOf = (list: readonly { key: string }[]) => list.map(r => r.key);

/** Hidden truth: what the items really carry and what is planted or latent in production, and what only that truth explains. */
const HIDDEN = [
  'bounced while flaky',
  'checks removed',
  'defects past a permanent check',
  'false positives',
  'hidden defects, easy tickets',
  'hidden defects, hard tickets',
  'latent defects',
  'misrouted',
  'planted defects',
  'removals blocked',
  'tokens burned by false positives',
];

/** What the player always sees: the clock, the balance, the player's own hours, acts and price, and what waits for the player. */
const ALWAYS = [
  'acts',
  'acts by name',
  'acts done',
  'acts waiting',
  'balance',
  'dark days in a row',
  'day',
  'ended',
  'held for player',
  'hours left',
  'incidents waiting for a hand',
  'milestones',
  'minute',
  'month',
  'parts unlocked',
  'price',
];

/** Runs that between them make every system return every reading it ever returns. */
const SAMPLES: readonly (readonly [string, string, number])[] = [
  ['ship-fit', 'idle', 120],
  ['live-responder', 'idle', 90],
  ['loop-unprotected', 'idle', 30],
  ['loop-holdout', 'idle', 30],
  ['tiers', 'idle', 5],
  ['routed-tiers', 'idle', 5],
  ['empty', 'ships-fit', 360],
  ['empty', 'raiser', 360],
];

describe('which readings a sensor reports', () => {
  test('a reading belongs to a group, or is always visible, or is hidden truth: none is left out', () => {
    const seen = new Set<string>();
    for (const [layout, bot, days] of SAMPLES) for (const key of keysOf(readings(runOf(layout, bot, days).world))) seen.add(key);
    expect([...seen].filter(key => !(key in SIGHT)).sort()).toEqual([]);
    // A reading nothing returns is a typo in the table, which would let the real one stay hidden.
    expect(Object.keys(SIGHT).filter(key => !seen.has(key)).sort()).toEqual([]);
  });

  test('a reading nobody has decided on is hidden', () => {
    expect(sightOf('a reading added later')).toBe('never');
  });

  test('the always-visible readings and the hidden ones are the ones named, and every other reading has a group', () => {
    const named = (sight: string) => Object.keys(SIGHT).filter(key => SIGHT[key] === sight).sort();
    expect(named('always')).toEqual(ALWAYS);
    expect(named('never')).toEqual(HIDDEN);
    for (const key of Object.keys(SIGHT)) expect([...GROUPS, 'always', 'never']).toContain(SIGHT[key]!);
  });

  test('each group reads what the bullet names, from a sensor row', () => {
    const named: Record<Group, string[]> = {
      health: ['incidents', 'outage minutes', 'deploys failed', 'reputation'],
      delivery: ['deploys', 'lead time', 'change lead time', 'change failure rate', 'time to restore', 'merged', 'caught'],
      market: ['users', 'signed up', 'subscribers', 'churned', 'revenue', 'features'],
      spend: ['cost', 'burn', 'runway', 'model credits', 'cloud credits', 'ci credits', 'root tank', 'reserve tank', 'part and item tanks'],
    };
    for (const group of GROUPS) {
      for (const key of named[group]) expect(SIGHT[key]).toBe(group);
      expect(RULES.parts.get(SENSORS[group])?.reports).toEqual([group]);
    }
  });
});

describe('what the player sees', () => {
  test('on the empty layout nothing but the always-visible readings', () => {
    const run = runOf('empty', 'idle', 30);
    expect(keysOf(seenReadings(run.world)).sort()).toEqual(ALWAYS);
  });

  test('each sensor adds exactly its group, and taking it away takes the group away', () => {
    for (const [layout, bot, days] of [['ship-fit', 'idle', 120], ['live', 'idle', 90]] as const) {
      const bare = runOf(layout, bot, days);
      const all = readings(bare.world);
      for (const group of GROUPS) {
        const run = runOf(layout, bot, days, [SENSORS[group]]);
        const expected = all.filter(r => sightOf(r.key) === 'always' || sightOf(r.key) === group).map(r => r.key);
        // The sensors that cut a stage change the run; the others leave the same keys to read.
        if (group === 'health') expect(keysOf(seenReadings(run.world))).toContain('incidents');
        else expect(keysOf(seenReadings(run.world))).toEqual(expected);
        const others = keysOf(seenReadings(run.world)).filter(key => sightOf(key) !== 'always');
        expect(others.length).toBeGreaterThan(0);
        expect(others.every(key => sightOf(key) === group)).toBe(true);
      }
      expect(keysOf(seenReadings(bare.world)).filter(key => sightOf(key) !== 'always')).toEqual([]);
    }
  });

  test('removing a sensor takes its group away at once, and two sensors of one kind report one group', () => {
    const run = runOf('ship-fit', 'idle', 30, ['analytics', 'analytics', 'cost meter']);
    const groups = new Set(keysOf(seenReadings(run.world)).map(sightOf));
    expect(groups).toEqual(new Set(['always', 'market', 'spend']));
    // The first sensor placed after the layout's four parts is part 5.
    expect(run.submit({ type: 'remove', id: 5 })).toBe(true);
    expect(new Set(keysOf(seenReadings(run.world)).map(sightOf)).has('market')).toBe(true);
    expect(run.submit({ type: 'remove', id: 6 })).toBe(true);
    expect(new Set(keysOf(seenReadings(run.world)).map(sightOf))).toEqual(new Set(['always', 'spend']));
  });

  test('hidden truth is not seen through any sensor, and every other reading is seen with all four', () => {
    const run = runOf('live-responder', 'idle', 90, Object.values(SENSORS));
    const seen = new Set(keysOf(seenReadings(run.world)));
    for (const key of HIDDEN) expect(seen.has(key)).toBe(false);
    expect(keysOf(readings(run.world)).filter(key => !seen.has(key)).sort()).toEqual(HIDDEN);
  });

  test('seen readings keep the order of the readings', () => {
    const run = runOf('live-responder', 'idle', 30, Object.values(SENSORS));
    const all = keysOf(readings(run.world));
    const seen = keysOf(seenReadings(run.world));
    expect(seen).toEqual(all.filter(key => seen.includes(key)));
  });
});

describe('a sensor changes nothing in the run', () => {
  const EVENTS = ['edit', 'cost'];

  test('a sensor that cuts no stage leaves every event as it was, but the placing and the rent', () => {
    for (const kind of ['metrics', 'analytics', 'cost meter']) {
      for (const [layout, bot] of [['prompt-deploy', 'clicker'], ['live-responder', 'idle']] as const) {
        const bare = runOf(layout, bot, 40);
        const sensed = runOf(layout, bot, 40, [kind]);
        const keep = (run: Run) => run.world.log.events.filter(e => !EVENTS.includes(e.kind) || (e.kind === 'cost' && e.data.account !== 'rent'));
        expect(keep(sensed).length).toBeGreaterThan(0);
        expect(keep(sensed)).toEqual(keep(bare));
        const rent = (run: Run) => run.world.log.events.filter(e => e.kind === 'cost' && e.data.account === 'rent').reduce((sum, e) => sum + (e.data.amount as number), 0);
        expect(rent(sensed) - rent(bare)).toBeCloseTo((RULES.parts.get(kind)!.rent * 40) / CLOCK.daysPerMonth, 6);
      }
    }
  });

  test('every sensor costs rent', () => {
    for (const kind of Object.values(SENSORS)) expect(RULES.parts.get(kind)!.rent).toBeGreaterThan(0);
  });
});

describe('the scores a sensor reveals', () => {
  const names = (run: Run) => scores(run.world).map(s => s.key);
  const seen = (run: Run) => seenScores(run.world).map(s => s.key);

  test('the longest run of dark days is always seen; runway needs spend; margin and token spend need market and spend', () => {
    const none = runOf('ship-fit', 'idle', 120);
    expect(seen(none)).toEqual(['longest run of dark days']);
    expect(seen(runOf('ship-fit', 'idle', 120, ['cost meter']))).toEqual(['longest run of dark days', 'months of runway']);
    expect(seen(runOf('ship-fit', 'idle', 120, ['analytics']))).toEqual(['longest run of dark days']);
    expect(seen(runOf('ship-fit', 'idle', 120, ['analytics', 'cost meter']))).toEqual(names(none));
  });
});

describe('--seen', () => {
  const options = (layout: string, seen: boolean) => ({ layout: layoutOf(layout), bot: botOf('idle'), days: 30, seed: 1, seen });
  const keys = (lines: readonly string[]) => lines.map(line => line.split(': ')[0]!);

  test('the empty layout prints only the always-visible readings, and a prompt-deploy factory no health reading', () => {
    const empty = play(RULES, options('empty', true)).lines;
    expect(keys(empty).filter(key => key in SIGHT).sort()).toEqual(ALWAYS);
    const plain = keys(play(RULES, options('prompt-deploy', true)).lines);
    for (const key of ['balance', 'day', 'hours left', 'dark days in a row']) expect(plain).toContain(key);
    expect(plain).not.toContain('incidents');
    expect(plain).not.toContain('outage minutes');
  });

  test('a monitored layout also prints incidents and outage minutes', () => {
    const monitored = keys(play(RULES, options('prompt-deploy-monitored', true)).lines);
    expect(monitored).toContain('incidents');
    expect(monitored).toContain('outage minutes');
    expect(monitored).not.toContain('subscribers');
  });

  test('without --seen every reading is printed, and the run is the same either way', () => {
    const all = play(RULES, options('prompt-deploy', false));
    const some = play(RULES, options('prompt-deploy', true));
    expect(keys(all.lines)).toContain('incidents');
    expect(keys(all.lines)).toContain('latent defects');
    expect(some.lines.length).toBeLessThan(all.lines.length);
    const tail = (lines: readonly string[]) => lines.filter(line => line.startsWith('digest: ') || line.startsWith('replay: '));
    expect(tail(some.lines)).toEqual(tail(all.lines));
    expect(some.lines.find(line => line.startsWith('score: '))).toBe('score: longest run of dark days 0');
  });
});

describe('sensor rows', () => {
  const row = (spec: Partial<Parameters<typeof partRow>[0]>) => partRow({ kind: 'sensor under test', role: 'sensor', ...spec });

  test('every sensor in the catalog reports a group, and nothing else reports', () => {
    for (const part of PARTS) {
      if (part.role === 'sensor') expect(part.reports.length).toBeGreaterThan(0);
      else expect(part.reports).toEqual([]);
    }
  });

  test('only a sensor reports, and a group is a known group, reported once', () => {
    expect(() => checkRow(row({ reports: ['health'] }))).not.toThrow();
    expect(() => checkRow(row({ role: 'gate', reports: ['health'] }))).toThrow('only a sensor reports');
    expect(() => checkRow(row({ reports: ['health', 'health'] }))).toThrow('reported once');
    expect(() => checkRow(row({ reports: ['weather' as Group] }))).toThrow('not a group');
  });

  test('monitoring keeps cutting the detect stage', () => {
    expect(RULES.parts.get('monitoring')!.cuts.detect).toBeLessThan(1);
    for (const kind of ['metrics', 'analytics', 'cost meter']) expect(RULES.parts.get(kind)!.cuts).toEqual({});
  });
});
