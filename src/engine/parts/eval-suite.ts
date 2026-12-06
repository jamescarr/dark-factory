import { partRow } from '../part';

/**
 * Runs a fixed set of tickets through every model tier each day and reports what each tier measures: the version its workers run on, and the newest version that is out. A day's run bills
 * tokens for every version it measures. It changes nothing in the run. With it placed, a version that is out
 * can be measured before a worker swaps to it, and a silent update shows as a change in the reading.
 */
export const evalSuite = partRow({
  kind: 'eval suite',
  role: 'sensor',
  icon: 'eval-suite',
  says: 'Measures each model tier on a fixed set of tickets.',
  unlock: 'first model event',
  rent: 20,
  reports: ['models'],
  lag: 60,
  noise: 0.02,
  measures: { tokens: 0.2, every: 1 },
});
