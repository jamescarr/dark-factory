import { TIER } from '../advice';
import { partRow } from '../part';

/**
 * Sits beside a worker and lends it a stronger model. Wired from its `advice` output to a worker's
 * `advice` input, it lifts each run of that worker toward the reach of the tier its `tier` setting
 * names, in proportion to how far that reach exceeds the worker's, and bills tokens for each run
 * (see `advice.ts`). It has no work ports: it takes no item.
 */
export const advisor = partRow({
  kind: 'advisor',
  role: 'controller',
  icon: 'advisor',
  says: "A stronger model lifts a weaker worker's runs.",
  unlock: 'hundred subscribers',
  ports: [{ name: 'advice', dir: 'out', carries: 'signal' }],
  rent: 100,
  settings: [TIER],
  advises: true,
});
