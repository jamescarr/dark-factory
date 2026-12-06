import { PROTECTED } from '../check';
import { partRow, passPorts } from '../part';

/** Fast, cheap and sharp on logic faults; a failure names the fault. */
export const unitTests = partRow({
  kind: 'unit tests',
  role: 'gate',
  icon: 'unit-tests',
  says: 'Checks a change for logic faults, quickly and cheaply.',
  unlock: 'first deploy',
  ports: passPorts('change', 4, true),
  capacity: 1,
  time: 5,
  cost: 1,
  account: 'ci',
  rent: 20,
  lens: 'unit tests',
  catchRates: { correctness: 0.7, fit: 0.1, operability: 0.1, maintainability: 0.3 },
  falsePositiveRate: 0.02,
  precision: 0.9,
  settings: [PROTECTED],
});
