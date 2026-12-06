import { partRow, passPorts } from '../part';

/** A review by a model: reads the change for fit and upkeep, and its failure report is vague. */
export const review = partRow({
  kind: 'review',
  role: 'gate',
  icon: 'review',
  says: 'A model reads a change for fit and upkeep, and reports it vaguely.',
  unlock: 'first incident',
  ports: passPorts('change', 4, true),
  capacity: 2,
  time: 10,
  cost: 3,
  account: 'tokens',
  lens: 'model',
  catchRates: { correctness: 0.3, fit: 0.6, operability: 0.3, maintainability: 0.6 },
  falsePositiveRate: 0.1,
  precision: 0.3,
});
