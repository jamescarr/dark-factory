import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { CLOCK } from '../../src/engine/clock';
import { DECK } from '../../src/engine/deck';
import { LAYOUTS } from '../../src/engine/layouts';
import type { OutsideRow } from '../../src/engine/outside';
import { play } from '../../src/engine/play';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';
import { deck, deckOf } from '../../src/engine/systems/deck';
import type { AnySystem } from '../../src/engine/system';
import { box, noise, sell, wind } from './fixture';

const DAY = CLOCK.minutesPerDay;

function dealt(seed: number, days: number, systems: readonly AnySystem[] = [deck], setup?: (run: Run) => void) {
  const run = new Run(makeRules({ parts: [box], systems, acts: [sell] }), seed);
  setup?.(run);
  while (run.world.t < days * DAY) run.step();
  return run.world.log.events.filter(e => e.kind === 'outside');
}

describe('the deck is dealt from the seed', () => {
  test('the same seed deals the same events on the same minutes whatever the player builds', () => {
    const bare = dealt(1, 90);
    expect(bare.length).toBeGreaterThan(0);
    const busy = dealt(1, 90, [noise(), deck, wind], run => {
      run.submit({ type: 'place', kind: 'box', x: 1, y: 2 });
      run.step();
      run.submit({ type: 'act', act: 'sell', args: { amount: 4 } });
    });
    expect(busy).toEqual(bare);
  });

  test('another seed deals a different deck', () => {
    expect(dealt(2, 90)).not.toEqual(dealt(1, 90));
  });

  test('a row that always lands lands once a day, one that never lands never does', () => {
    const always: OutsideRow = { kind: 'always', perDay: 1 };
    const never: OutsideRow = { kind: 'never', perDay: 0 };
    const events = dealt(1, 30, [deckOf([always, never])]);
    expect(events.map(e => e.data.event)).toEqual(Array(30).fill('always'));
    expect(events.map(e => Math.floor(e.t / DAY))).toEqual([...Array(30).keys()]);
  });

  test('a row lands about as often as its chance says', () => {
    const events = dealt(1, 1000, [deckOf([{ kind: 'some', perDay: 0.2 }])]);
    expect(events.length).toBeGreaterThan(150);
    expect(events.length).toBeLessThan(250);
  });

  test('adding a row leaves the first row’s events as they were', () => {
    const first: OutsideRow = { kind: 'first', perDay: 0.1 };
    const alone = dealt(1, 200, [deckOf([first])]);
    const both = dealt(1, 200, [deckOf([first, { kind: 'second', perDay: 0.1 }])]);
    expect(alone.length).toBeGreaterThan(0);
    expect(both.filter(e => e.data.event === 'first')).toEqual(alone);
    expect(both.some(e => e.data.event === 'second')).toBe(true);
  });
});

describe('the deck as shipped', () => {
  test('ten rows, sorted by kind, and a changed row is a changed save revision', () => {
    expect(DECK.map(r => r.kind)).toEqual([
      'bad dependency',
      'competitor ships',
      'cost spike',
      'deprecation',
      'expired certificate',
      'flaky ci',
      'new model',
      'provider outage',
      'silent update',
      'traffic spike',
    ]);
    const revision = (rows: readonly OutsideRow[]) => makeRules({ parts: [], systems: [deckOf(rows)], acts: [] }).revision;
    const bumped = DECK.map((r, i) => (i === 0 ? { ...r, perDay: r.perDay + 0.001 } : r));
    expect(revision(bumped)).not.toBe(revision(DECK));
  });

  test('every kind lands somewhere in a long run', () => {
    const run = new Run(makeRules({ parts: [box], systems: [deck], acts: [sell] }), 1);
    while (run.world.t < 720 * DAY) run.step();
    const kinds = new Set(run.world.log.events.filter(e => e.kind === 'outside' || e.kind === 'model' || e.kind === 'competitor').map(e => e.data.event));
    expect([...kinds].sort()).toEqual(DECK.map(r => r.kind));
  });

  test('an event of the model market is a model event and one in which a competitor ships is a competitor event: neither opens an incident or is in the outside events line', () => {
    const run = new Run(makeRules({ parts: [box], systems: [deck], acts: [sell] }), 1);
    while (run.world.t < 720 * DAY) run.step();
    const kinds = (kind: string) => new Set(run.world.log.events.filter(e => e.kind === kind).map(e => e.data.event));
    expect([...kinds('model')].sort()).toEqual(['deprecation', 'new model', 'silent update']);
    expect([...kinds('competitor')]).toEqual(['competitor ships']);
    expect([...kinds('outside')].sort()).toEqual(['bad dependency', 'cost spike', 'expired certificate', 'flaky ci', 'provider outage', 'traffic spike']);
  });

  test('play prints one outside events line, the same for a seed and different for another, and it replays', () => {
    const layout = LAYOUTS.find(l => l.name === 'empty')!;
    const bot = BOTS.find(b => b.name === 'idle')!;
    const line = (seed: number) => {
      const out = play(RULES, { layout, bot, days: 90, seed });
      expect(out.replayMatches).toBe(true);
      return out.lines.filter(l => l.startsWith('outside events:'));
    };
    expect(line(1)).toHaveLength(1);
    expect(line(1)).toEqual(line(1));
    expect(line(2)).not.toEqual(line(1));

    const events = dealt(1, 90).map(e => e.data.event);
    expect(line(1)[0]).toStartWith(`outside events: ${events.length} (day `);
  });
});
