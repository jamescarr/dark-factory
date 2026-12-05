import type { Act } from '../act';
import { canRaise, raiseSetting } from '../factory';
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
  accepts: (world, args) => canRaise(world, part(args), TEMPLATE.name),
  minutes: () => TUNING.minutes,
  apply: (world, args) => void raiseSetting(world, part(args), TEMPLATE.name),
};
