import type { Act } from '../act';
import { raiseRefusal, raiseSetting } from '../factory';
import { REASONS } from '../reasons';
import { TEMPLATE } from '../trigger';

const TUNING = { minutes: 120 };

const part = (args: { readonly part?: unknown }): number => (typeof args.part === 'number' ? args.part : NaN);

/**
 * The player writes more down in a part's prompt template: its clarity goes up one step, for every
 * run the part starts on its own from then on. Refused for a part with no template or one at the top.
 */
export const improveTemplate: Act = {
  name: 'improve template',
  tuning: TUNING,
  refuses: (world, args) => raiseRefusal(world, part(args), TEMPLATE.name),
  blocked: world => ([...world.stations.values()].some(station => station.row.settings.some(s => s.name === TEMPLATE.name)) ? REASONS.templatesAtTop : REASONS.noTemplate),
  minutes: () => TUNING.minutes,
  apply: (world, args) => void raiseSetting(world, part(args), TEMPLATE.name),
};
