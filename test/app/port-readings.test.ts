import { describe, expect, test } from 'bun:test';
import { conditionReadings, ruleReadings } from '../../src/engine/readings';
import { partRow, passPorts } from '../../src/engine/part';
import { makeRules } from '../../src/engine/rules';
import { Run } from '../../src/engine/run';

const stage = partRow({
  kind: 'stage',
  role: 'gate',
  ports: [...passPorts('change', 4, true), { name: 'alerts', dir: 'out', carries: 'signal' }, { name: 'watch', dir: 'in', carries: 'signal', queue: 1 }],
});

function run(): Run {
  const r = new Run(makeRules({ parts: [stage], systems: [], acts: [] }), 1);
  for (let i = 0; i < 2; i++) r.submit({ type: 'place', kind: 'stage', x: i * 400, y: 0 });
  return r;
}

describe('rule readings', () => {
  test('every work output reads its rule, in port order, and signal outputs read none', () => {
    const r = run();
    expect(ruleReadings(r.world, 1)).toEqual([
      { key: 'done', value: 'first free' },
      { key: 'failed', value: 'first free' },
      { key: 'gave up', value: 'first free' },
    ]);
    expect(r.submit({ type: 'rule', id: 1, port: 'failed', rule: 'copy to each' })).toBe(true);
    expect(ruleReadings(r.world, 1).map(x => x.value)).toEqual(['first free', 'copy to each', 'first free']);
    expect(ruleReadings(r.world, 99)).toEqual([]);
  });
});

describe('condition readings', () => {
  test('a wire reads what it takes once a condition is set, and nothing before or after', () => {
    const r = run();
    r.submit({ type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' });
    expect(conditionReadings(r.world, 1)).toEqual([]);
    r.submit({ type: 'condition', id: 1, condition: { fact: 'number', test: 'at least', value: 7 } });
    expect(conditionReadings(r.world, 1)).toEqual([
      { key: 'fact', value: 'number' },
      { key: 'test', value: 'at least' },
      { key: 'value', value: 7 },
    ]);
    r.submit({ type: 'condition', id: 1, condition: null });
    expect(conditionReadings(r.world, 1)).toEqual([]);
    expect(conditionReadings(r.world, 42)).toEqual([]);
  });
});
