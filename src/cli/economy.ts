/**
 * Test 2: play every bot factory for 100 shifts on the sandbox economy, several seeds each.
 *
 *   bun run economy [--shifts 100] [--seeds 5]
 */
import { parseArgs } from 'node:util';
import { economyTest } from '../sim/experiments';

const { values } = parseArgs({
  options: {
    shifts: { type: 'string', default: '100' },
    seeds: { type: 'string', default: '5' },
  },
});

const shifts = Number(values.shifts);
const seeds = Array.from({ length: Number(values.seeds) }, (_, i) => i + 1);
const started = performance.now();
const result = economyTest(seeds, shifts);
const ms = Math.round(performance.now() - started);

const marks = [0, 10, 25, 50, 75, shifts];
console.log(`${result.runs.length} runs of ${shifts} shifts in ${ms} ms\n`);
console.log(`  ${'bot'.padEnd(14)} seed  ${marks.map(m => `s${m}`.padStart(6)).join('')}   peak  fate`);
for (const r of result.runs) {
  const cols = marks.map(m => String(Math.round(r.users[m]!)).padStart(6)).join('');
  console.log(`  ${r.bot.padEnd(14)} ${String(r.seed).padStart(4)}  ${cols} ${String(Math.round(r.peak)).padStart(6)}  ${r.fate}`);
}
console.log(`\n${result.reason}`);
process.exit(result.pass ? 0 : 1);
