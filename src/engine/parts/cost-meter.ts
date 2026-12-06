import { partRow } from '../part';

/** Reads the money going out: cost, burn, runway, credits and tanks. It changes nothing in the run and only costs rent. */
export const costMeter = partRow({
  kind: 'cost meter',
  role: 'sensor',
  icon: 'cost-meter',
  says: 'Reads the money going out: cost, burn, runway and tanks.',
  unlock: 'first subscriber',
  rent: 30,
  reports: ['spend'],
});
