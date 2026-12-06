import { partRow } from '../part';

/** Reads the market: users, sign-ups, subscribers, churn, revenue and features. It changes nothing in the run and only costs rent. */
export const analytics = partRow({
  kind: 'analytics',
  role: 'sensor',
  icon: 'analytics',
  says: 'Reads the market: users, subscribers, churn and revenue.',
  unlock: 'first subscriber',
  rent: 50,
  reports: ['market'],
});
