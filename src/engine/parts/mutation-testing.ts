import { partRow } from '../part';

/** Reads what each gate really catches, as its checks wear: the suite's real catch rates. It changes nothing in the run and only costs money: rent, and a bill to `ci` for each gate placed. Its figures are a day old and a little rough. */
export const mutationTesting = partRow({
  kind: 'mutation testing',
  role: 'sensor',
  icon: 'mutation-testing',
  says: 'Reports what the gates really catch.',
  unlock: 'hundred subscribers',
  rent: 60,
  reports: ['suite'],
  lag: 1440,
  noise: 0.05,
  perGate: 30,
});
