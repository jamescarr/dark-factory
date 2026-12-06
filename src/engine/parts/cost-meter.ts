import { partRow } from '../part';

/** Reads the money going out: cost, burn, runway, credits and tanks. It changes nothing in the run and only costs money. Its figures are a few hours old and a little rough. */
export const costMeter = partRow({
  kind: 'cost meter',
  role: 'sensor',
  icon: 'cost-meter',
  says: 'Reads the money going out: cost, burn, runway and tanks.',
  unlock: 'first subscriber',
  rent: 30,
  reports: ['spend'],
  lag: 240,
  noise: 0.03,
  perUser: 10,
});
