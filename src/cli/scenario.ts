/**
 * Play a scripted scenario on the board's factory, headless: one shift report per shift, plus the
 * events that matter (red main, escapes, incidents, blocks, drops, budget stops).
 *
 *   bun run scenario             the default, three-knobs
 *   bun run scenario red-main
 */
import { TUNING } from '../sim/model';
import { clock, formatShift } from '../sim/report';
import { DEFAULT_KNOBS, SCENARIOS, boardSim, describeKnobs, type ScenarioName } from '../sim/scenario';
import type { SimEvent } from '../sim/sim';

const SHOWN: readonly SimEvent['type'][] = ['red', 'green', 'escape', 'incident', 'block', 'drop', 'budget-stop'];

const name = (process.argv[2] ?? 'three-knobs') as ScenarioName;
const scenario = Object.hasOwn(SCENARIOS, name) ? SCENARIOS[name] : undefined;
if (!scenario) {
  console.error(`unknown scenario ${name}; one of ${Object.keys(SCENARIOS).join(', ')}`);
  process.exit(2);
}

const sim = boardSim(scenario.seed, DEFAULT_KNOBS, true);
const log = sim.log!;
let logged = 0;
scenario.shifts.forEach((shift, i) => {
  sim.setConfig(shift.knobs);
  const report = sim.runShift();
  console.log(`--- shift ${i + 1}: ${shift.title} (${describeKnobs(sim.config).join(', ')})`);
  console.log(formatShift(report, sim.reports[i - 1]));
  const events = log.slice(logged).filter(e => SHOWN.includes(e.type));
  logged = log.length;
  console.log('  events:');
  if (!events.length) console.log('    none');
  for (const e of events) console.log(`    ${clock(e.t % TUNING.shiftMinutes)} ${e.type} #${e.id}${e.detail ? ` ${e.detail}` : ''}`);
  console.log();
});
