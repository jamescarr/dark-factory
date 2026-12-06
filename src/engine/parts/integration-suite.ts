import { PROTECTED } from '../check';
import { partRow, passPorts } from '../part';

/**
 * Slower and dearer; sees how the change behaves with the rest, and is the flakier check. It runs
 * the factory's permanent checks too: each takes `perCheck.time` more minutes and `perCheck.cost`
 * more tokens on every change it works.
 */
export const integrationSuite = partRow({
  kind: 'integration suite',
  role: 'gate',
  icon: 'integration-suite',
  says: 'Checks how a change behaves with the rest, slowly and at a cost.',
  unlock: 'first incident',
  ports: passPorts('change', 4, true),
  capacity: 2,
  time: 20,
  cost: 4,
  account: 'ci',
  rent: 60,
  lens: 'integration suite',
  catchRates: { correctness: 0.4, fit: 0.2, operability: 0.7, maintainability: 0.1 },
  falsePositiveRate: 0.05,
  precision: 0.6,
  perCheck: { time: 5, cost: 1 },
  settings: [PROTECTED],
});
