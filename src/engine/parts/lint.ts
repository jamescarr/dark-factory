import { partRow, passPorts } from '../part';

/**
 * Cheap and quick, with a lens of its own: sharp on upkeep and a little on logic faults, blind to how
 * a change behaves in production, and almost never wrong about a change it fails.
 */
export const lint = partRow({
  kind: 'lint',
  role: 'gate',
  icon: 'lint',
  says: 'Checks a change for upkeep problems, quickly and cheaply.',
  unlock: 'first deploy',
  ports: passPorts('change', 4, true),
  capacity: 1,
  time: 2,
  cost: 0.5,
  account: 'ci',
  rent: 10,
  lens: 'lint',
  catchRates: { correctness: 0.25, fit: 0, operability: 0.05, maintainability: 0.7 },
  falsePositiveRate: 0.002,
  precision: 0.8,
});
