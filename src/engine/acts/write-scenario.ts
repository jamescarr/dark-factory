import type { Act } from '../act';
import { raiseRefusal, raiseSetting } from '../factory';
import { SCENARIOS } from '../holdout';
import { REASONS } from '../reasons';

const TUNING = { minutes: 90 };

const part = (args: { readonly part?: unknown }): number => (typeof args.part === 'number' ? args.part : NaN);

/**
 * The player writes one more scenario for a part that holds them out: its catch rates go up one
 * step, for good. Refused for a part with no scenarios setting or one already at its top.
 */
export const writeScenario: Act = {
  name: 'write scenario',
  tuning: TUNING,
  refuses: (world, args) => raiseRefusal(world, part(args), SCENARIOS.name),
  blocked: world => ([...world.stations.values()].some(station => station.row.settings.some(s => s.name === SCENARIOS.name)) ? REASONS.scenariosFull : REASONS.noScenarioPart),
  minutes: () => TUNING.minutes,
  apply: (world, args) => void raiseSetting(world, part(args), SCENARIOS.name),
};
