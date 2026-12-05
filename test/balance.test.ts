/**
 * The plan's kill criteria as regression guards: a tuning change that collapses the Pareto front
 * or lets an unchanged factory run away fails here, headless, before anyone plays it.
 */
import { expect, test } from 'bun:test';
import { makeContract } from '../src/sim/demand';
import { economyTest, sampleConfigs, sweep } from '../src/sim/experiments';

test('test 1: the three axes trade off on the benchmark contract', () => {
  const result = sweep(makeContract({ seed: 7 }), sampleConfigs(200, 1));
  expect(result.reason).toStartWith('PASS');
  expect(result.frontDesigns.length).toBeGreaterThanOrEqual(5);
});

test('test 2: the sandbox economy neither stalls nor runs away', () => {
  const result = economyTest([1, 2, 3, 4, 5], 100);
  expect(result.reason).toStartWith('PASS');
  expect(result.runs.some(r => r.fate === 'plateau')).toBe(true);
});
