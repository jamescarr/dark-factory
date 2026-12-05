import { partRow } from '../part';

/** Reads the market: users, sign-ups, subscribers, churn, revenue and features. It changes nothing in the run and only costs rent. */
export const analytics = partRow({
  kind: 'analytics',
  role: 'sensor',
  rent: 50,
  reports: ['market'],
});
