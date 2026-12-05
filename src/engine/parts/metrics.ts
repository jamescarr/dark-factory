import { partRow } from '../part';

/** Reads the flow of work: deploys, lead times, change failure rate, time to restore, merges and catches. It changes nothing in the run and only costs rent. */
export const metrics = partRow({
  kind: 'metrics',
  role: 'sensor',
  rent: 40,
  reports: ['delivery'],
});
