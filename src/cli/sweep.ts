/**
 * Test 1: sweep factory configurations on one benchmark contract and print the Pareto front.
 *
 *   bun run sweep [--configs 200] [--contract 7] [--sample 1]
 */
import { parseArgs } from 'node:util';
import { makeContract } from '../sim/demand';
import { designOf, sampleConfigs, SPACE_SIZE, sweep } from '../sim/experiments';
import { describeConfig } from '../sim/model';
import { minutes } from '../sim/report';
import { SATISFACTION_FLOOR } from '../sim/score';

const { values } = parseArgs({
  options: {
    configs: { type: 'string', default: '200' },
    contract: { type: 'string', default: '7' },
    sample: { type: 'string', default: '1' },
  },
});

const contract = makeContract({ seed: Number(values.contract) });
const configs = sampleConfigs(Number(values.configs), Number(values.sample));
const started = performance.now();
const result = sweep(contract, configs);
const ms = Math.round(performance.now() - started);

console.log(`contract ${contract.seed}: ${contract.specs.length} items over ${contract.lastShift + 1} shifts, $${contract.budgetPerShift}/shift`);
console.log(`${configs.length} of ${SPACE_SIZE} configurations in ${ms} ms`);
console.log(`${result.scored.length} meet the satisfaction floor of ${SATISFACTION_FLOOR}\n`);
console.log('Pareto front (lower is better on all three):');
console.log(`  ${'$/merge'.padStart(8)} ${'lead'.padStart(8)} ${'attn/merge'.padStart(10)} ${'sat'.padStart(5)}  design`);
for (const s of result.front) {
  console.log(
    `  ${s.tokensPerMerge.toFixed(1).padStart(8)} ${minutes(s.leadTime).padStart(8)} ${s.attentionPerMerge.toFixed(2).padStart(10)} ${s.satisfaction.toFixed(2).padStart(5)}  ${describeConfig(s.config)}`,
  );
}
console.log(`\ndistinct designs on the front (${result.frontDesigns.length}):`);
for (const d of result.frontDesigns) console.log(`  ${d}`);
const best = (axis: 'tokensPerMerge' | 'leadTime' | 'attentionPerMerge') =>
  result.scored.reduce((a, b) => (b[axis] < a[axis] ? b : a));
console.log('\nbest per axis:');
for (const axis of ['tokensPerMerge', 'leadTime', 'attentionPerMerge'] as const) {
  const b = best(axis);
  console.log(`  ${axis.padEnd(18)} ${designOf(b.config)} (${describeConfig(b.config)})`);
}
console.log(`\n${result.reason}`);
process.exit(result.pass ? 0 : 1);
