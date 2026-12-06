import { partRow, passPorts } from '../part';
import { EFFORT } from '../roll';
import { ROUNDS } from '../rework';

/** A gate with a model: it fails a change, fixes it itself and looks again, until a round passes or its rounds are spent. */
export const evaluator = partRow({
  kind: 'evaluator',
  role: 'gate',
  icon: 'evaluator',
  says: 'Fails a change, fixes it itself and looks again.',
  unlock: 'ten merges',
  ports: passPorts('change', 4, true),
  capacity: 1,
  time: 20,
  cost: 3,
  account: 'tokens',
  rent: 0,
  lens: 'evaluator',
  catchRates: { correctness: 0.6, fit: 0.5, operability: 0.3, maintainability: 0.5 },
  falsePositiveRate: 0.05,
  precision: 0.7,
  model: { tier: 'evaluator', reach: 0.6, provider: 'north', context: 200 },
  settings: [EFFORT, ROUNDS],
});
