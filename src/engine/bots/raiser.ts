import type { Bot } from '../bot';
import { fundingOf } from '../systems/funding';

/** Asks for a round whenever none is open, and stops after two asks. Ships nothing. */
export const raiser: Bot = {
  name: 'raiser',
  start: () => world => {
    const funding = fundingOf(world);
    return funding && funding.round === null && funding.raised + funding.refused < 2 ? [{ type: 'raise' }] : [];
  },
};
