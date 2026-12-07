import { describe, expect, test } from 'bun:test';
import { BOTS } from '../../src/engine/bots';
import { RULES } from '../../src/engine/catalog';
import { LAYOUTS } from '../../src/engine/layouts';
import { byMargin, comparedLayouts, sweep, sweepOutcomes, SWEEP_SIZES, type Outcome } from '../../src/engine/sweep';

const idle = BOTS.find(b => b.name === 'idle')!;
const layouts = (...names: string[]) => names.map(name => LAYOUTS.find(l => l.name === name)!);
const outcome = (layout: string, margin: number | null, net: number): Outcome => ({ layout, margin, net, tier: 0 });

describe('the sweep', () => {
  test('it runs at three sizes: 100, 2,000 and 20,000 users', () => {
    expect(SWEEP_SIZES).toEqual([100, 2000, 20000]);
  });

  test('the compared layouts include the widest factory and stand on their own: each ships to production', () => {
    const names = comparedLayouts().map(l => l.name);
    expect(names).toContain('wide-loop');
    expect(names.length).toBeGreaterThan(3);
    expect(names).toEqual([...names].sort());
  });

  test('a larger margin ranks first; a layout that earned nothing ranks below every one that did, by what it lost', () => {
    const ranked = [
      outcome('lost most', null, -9000),
      outcome('small margin', -0.5, -100),
      outcome('best margin', 0.1, 5),
      outcome('lost least', null, -10),
      outcome('worse margin, larger net', -0.9, 800),
    ].sort(byMargin);
    expect(ranked.map(o => o.layout)).toEqual(['best margin', 'small margin', 'worse margin, larger net', 'lost least', 'lost most']);
  });

  test('equal margins rank by net, and a ranking does not depend on the order the layouts were run in', () => {
    const a = outcome('a', 0.2, 10);
    const b = outcome('b', 0.2, 30);
    expect([a, b].sort(byMargin).map(o => o.layout)).toEqual(['b', 'a']);
    expect([b, a].sort(byMargin).map(o => o.layout)).toEqual(['b', 'a']);
  });

  test('its lines are a tier line, the front, and a count of the layouts that lost money, then the digest and the replay', () => {
    const { lines, replayMatches } = sweep(RULES, { bot: idle, days: 20, seed: 1, layouts: layouts('live', 'wide-loop'), sizes: [100, 2000] });
    expect(replayMatches).toBe(true);
    expect(lines.filter(line => line.startsWith('tier: '))).toEqual(['tier: 100', 'tier: 2000']);
    expect(lines).toContain('layouts compared: 2');
    expect(lines.filter(line => /^ {2}\d\. /.test(line))).toHaveLength(4);
    expect(lines.filter(line => line.startsWith('  losing money: '))).toHaveLength(2);
    expect(lines.at(-2)).toMatch(/^digest: [0-9a-f]{8}$/);
    expect(lines.at(-1)).toBe('replay: match');
  });

  test('the same run twice prints the same lines', () => {
    const options = { bot: idle, days: 20, seed: 1, layouts: layouts('live'), sizes: [100] };
    expect(sweep(RULES, options).lines).toEqual(sweep(RULES, options).lines);
  });

  test('the best layout differs between sizes, and the widest factory loses money at the smallest', () => {
    const small = 100;
    const large = 20000;
    const { sizes } = sweepOutcomes(RULES, {
      bot: idle,
      days: 180,
      seed: 1,
      layouts: layouts('live-chaos-sandboxed', 'live-responder-sandboxed', 'wide-loop'),
      sizes: [small, large],
    });
    const [atSmall, atLarge] = sizes;
    expect(atSmall!.users).toBe(small);
    expect(atLarge!.users).toBe(large);
    expect(atSmall!.ranked[0]!.layout).not.toBe(atLarge!.ranked[0]!.layout);
    const widest = atSmall!.ranked.find(o => o.layout === 'wide-loop')!;
    expect(widest.net).toBeLessThan(0);
    expect(atSmall!.ranked[0]!.layout).not.toBe('wide-loop');
  }, 120_000);
});
