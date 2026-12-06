import { partRow } from '../part';

/**
 * Runs a release in a copy of production before it goes live. It looks at every change in the
 * release with a lens of its own, sharp on how a change behaves in production and so on the faults
 * unit tests cannot see. A change it catches is pulled out of the release and leaves by `failed`
 * with a failure report; the rest of the release leaves by `done`, on to production.
 */
export const staging = partRow({
  kind: 'staging',
  role: 'gate',
  icon: 'staging',
  says: 'Runs a release in a copy of production before it goes live.',
  unlock: 'first incident',
  ports: [
    { name: 'in', dir: 'in', carries: 'release', queue: 4 },
    { name: 'done', dir: 'out', carries: 'release' },
    { name: 'failed', dir: 'out', carries: 'change' },
    { name: 'gave up', dir: 'out', carries: 'release' },
  ],
  capacity: 1,
  time: 30,
  cost: 8,
  account: 'cloud',
  rent: 80,
  lens: 'staging',
  catchRates: { correctness: 0.3, fit: 0, operability: 0.7, maintainability: 0 },
  falsePositiveRate: 0.01,
  precision: 0.7,
});
