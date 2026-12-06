import { partRow } from '../part';

/** Reads the market: users, sign-ups, subscribers, churn, revenue and features. It changes nothing in the run unless a wire carries a figure to a controller, and costs money. Its `subscribers` and `visits` outputs are as late and rough as its figures. It is the slowest and roughest sensor, and bills most for the traffic it counts. */
export const analytics = partRow({
  kind: 'analytics',
  role: 'sensor',
  icon: 'analytics',
  says: 'Reads the market: users, subscribers, churn and revenue.',
  unlock: 'first subscriber',
  ports: [
    { name: 'subscribers', dir: 'out', carries: 'signal' },
    { name: 'visits', dir: 'out', carries: 'signal' },
  ],
  rent: 50,
  reports: ['market'],
  lag: 180,
  noise: 0.1,
  perUser: 100,
});
