import { SCENARIOS } from '../holdout';
import { partRow, passPorts } from '../part';

/**
 * A gate on changes whose checks the player writes and the worker's run never sees: a run cannot
 * remove them. It sees correctness and fit, a little at first and more with each scenario written.
 */
export const holdoutScenarios = partRow({
  kind: 'holdout scenarios',
  role: 'gate',
  icon: 'holdout-scenarios',
  says: 'Checks the worker never sees, so a run cannot game them.',
  unlock: 'ten merges',
  ports: passPorts('change', 4, true),
  capacity: 2,
  time: 15,
  cost: 2,
  account: 'ci',
  rent: 40,
  lens: 'holdout',
  catchRates: { correctness: 0.2, fit: 0.2, operability: 0, maintainability: 0 },
  perScenario: { correctness: 0.05, fit: 0.05, operability: 0, maintainability: 0 },
  falsePositiveRate: 0.01,
  precision: 0.7,
  settings: [SCENARIOS],
});
