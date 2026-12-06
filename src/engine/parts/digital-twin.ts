import { partRow } from '../part';

/**
 * Runs a release against copies of the outside services before it goes live. It sees what review
 * cannot: a defect a bad dependency planted is seen without a draw, and operability faults are seen
 * a little more often than staging sees them. It bills no cost for the items it works, only a high
 * rent. A change it catches is pulled out of the release and leaves by `failed` with a failure
 * report; the rest of the release leaves by `done`, on to production.
 */
export const digitalTwin = partRow({
  kind: 'digital twin',
  role: 'gate',
  icon: 'digital-twin',
  says: 'Runs a release against copies of the outside services.',
  unlock: 'first bad dependency',
  ports: [
    { name: 'in', dir: 'in', carries: 'release', queue: 4 },
    { name: 'done', dir: 'out', carries: 'release' },
    { name: 'failed', dir: 'out', carries: 'change' },
    { name: 'gave up', dir: 'out', carries: 'release' },
  ],
  capacity: 1,
  time: 45,
  rent: 400,
  lens: 'twin',
  catchRates: { correctness: 0.4, fit: 0, operability: 0.72, maintainability: 0 },
  falsePositiveRate: 0.02,
  precision: 0.8,
  seesPlanted: true,
});
