/**
 * Play a bot factory headless and print a shift report per shift.
 *
 *   bun run shift --factory manager --seed 7            one benchmark contract, then its score
 *   bun run shift --factory manager --economy --shifts 20  the sandbox economy
 */
import { parseArgs } from 'node:util';
import { economyDemand, makeContract } from '../sim/demand';
import { graphFromConfig } from '../sim/graph';
import { describeConfig } from '../sim/model';
import { PRESETS, type PresetName } from '../sim/presets';
import { formatScore, formatShift } from '../sim/report';
import { runContract } from '../sim/score';
import { DEFAULT_ECONOMY, Sim, type ShiftStats } from '../sim/sim';

const { values } = parseArgs({
  options: {
    factory: { type: 'string', default: 'manager' },
    seed: { type: 'string', default: '7' },
    shifts: { type: 'string', default: '10' },
    economy: { type: 'boolean', default: false },
  },
});

const name = values.factory as PresetName;
const config = PRESETS[name];
if (!config) {
  console.error(`unknown factory ${name}; one of ${Object.keys(PRESETS).join(', ')}`);
  process.exit(2);
}
const seed = Number(values.seed);

function printAll(reports: readonly ShiftStats[]): void {
  reports.forEach((r, i) => console.log(`${formatShift(r, reports[i - 1])}\n`));
}

console.log(`${name}: ${describeConfig(config)}\n`);
if (values.economy) {
  const sim = new Sim({ graph: graphFromConfig(config), demand: economyDemand({ seed }), seed, economy: DEFAULT_ECONOMY });
  const shifts = Number(values.shifts);
  for (let i = 0; i < shifts; i++) sim.runShift();
  printAll(sim.reports);
} else {
  const { sim, score } = runContract(config, makeContract({ seed }));
  printAll(sim.reports);
  console.log(formatScore(score));
}
