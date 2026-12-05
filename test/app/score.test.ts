import { describe, expect, test } from 'bun:test';
import { RULES } from '../../src/engine/catalog';
import { readings } from '../../src/engine/readings';
import { Run } from '../../src/engine/run';
import { scores } from '../../src/engine/scores';
import { foldStrip, stripReadings, written } from '../../src/app/money';

const keys = (list: readonly { key: string }[]) => list.map(r => r.key);

describe('the score panel', () => {
  test('it reads the four scores the engine returns, each written with its unit', () => {
    const run = new Run(RULES, 1);
    for (let i = 0; i < 1500; i++) run.step();
    const shown = scores(run.world).map(s => [s.key, written(s)]);
    expect(shown).toEqual([
      ['longest run of dark days', '1 day'],
      ['months of runway', '9 months'],
      ['margin', 'none'],
      ['token spend per revenue dollar', 'none'],
    ]);
  });

  test('units follow the number, one or many, and the runway of a run that earns what it spends is unbounded', () => {
    expect(written({ key: 'longest run of dark days', value: 0 })).toBe('0 days');
    expect(written({ key: 'longest run of dark days', value: 12 })).toBe('12 days');
    expect(written({ key: 'months of runway', value: 1 })).toBe('1 month');
    expect(written({ key: 'months of runway', value: Infinity })).toBe('\u221e months');
    expect(written({ key: 'months of runway', value: 'none' })).toBe('none');
    expect(written({ key: 'margin', value: '-40%' })).toBe('-40%');
    expect(written({ key: 'token spend per revenue dollar', value: 0.25 })).toBe('0.25 tokens');
    expect(written({ key: 'token spend per revenue dollar', value: 1 })).toBe('1 token');
  });

  test('the runway the score shows is the runway the bank line shows', () => {
    const run = new Run(RULES, 1);
    for (let i = 0; i < 4000; i++) run.step();
    const bank = readings(run.world).find(r => r.key === 'runway')!;
    const score = scores(run.world).find(s => s.key === 'months of runway')!;
    expect(written(score)).toBe(written(bank));
  });
});

describe('the strip folds what it does not keep in view', () => {
  test('burn, revenue, subscribers and reputation stay in the line, in that order, and every other reading folds', () => {
    const all = readings(new Run(RULES, 1).world);
    const { view, fold } = foldStrip(stripReadings(all).filter(r => r.key !== 'day' && r.key !== 'minute'));
    expect(keys(view)).toEqual(['burn', 'revenue', 'subscribers', 'reputation']);
    expect(fold.length).toBeGreaterThan(10);
    for (const key of ['burn', 'revenue', 'subscribers', 'reputation']) expect(keys(fold)).not.toContain(key);
  });

  test('nothing is dropped and the engine order of the folded readings is kept', () => {
    const strip = stripReadings(readings(new Run(RULES, 1).world));
    const { view, fold } = foldStrip(strip);
    expect([...keys(view), ...keys(fold)].sort()).toEqual(keys(strip).sort());
    expect(keys(fold)).toEqual(keys(strip).filter(k => keys(fold).includes(k)));
  });

  test('a reading the engine adds later folds with no change', () => {
    const strip = [...stripReadings(readings(new Run(RULES, 1).world)), { key: 'a reading added later', value: 3 }];
    expect(keys(foldStrip(strip).fold)).toContain('a reading added later');
  });
});
