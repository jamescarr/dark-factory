import { CLOCK } from '../clock';
import type { Layout } from '../layout';
import { shipFit } from './ship-fit';

/**
 * The `ship-fit` factory, shipped on day 0 with nothing wrong in it, and then production goes down
 * for ten days from day 45. Reputation falls through the outage and the subscribers leave weeks
 * after it, as the retention step hears of it; reputation then takes far longer to come back than it
 * took to fall, and so do the subscribers.
 */
export const liveOutage: Layout = {
  name: 'live-outage',
  inputs: [...shipFit.inputs, { type: 'outage', from: 45 * CLOCK.minutesPerDay, minutes: 10 * CLOCK.minutesPerDay }],
};
