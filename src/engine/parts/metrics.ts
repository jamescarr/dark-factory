import { partRow } from '../part';

/** Reads the flow of work: deploys, lead times, change failure rate, time to restore, merges and catches. It changes nothing in the run and only costs money. Its figures are an hour old and a little rough. */
export const metrics = partRow({
  kind: 'metrics',
  role: 'sensor',
  icon: 'metrics',
  says: 'Reads the flow of work: deploys, lead times and failures.',
  unlock: 'first subscriber',
  rent: 40,
  reports: ['delivery'],
  lag: 60,
  noise: 0.05,
  perUser: 20,
});
