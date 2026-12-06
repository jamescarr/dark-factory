import { partRow } from '../part';

/**
 * Watches production, so an incident is found in minutes and not through churn. It cuts detect to a
 * fiftieth, and its `alert` port carries the number of incidents found and still open to whatever is
 * wired to it, and its `outage minutes today` port what it says of that number, late and rough. It reads the health of production: incidents, outage minutes, failed deploys and
 * reputation. It is the quickest and steadiest sensor.
 */
export const monitoring = partRow({
  kind: 'monitoring',
  role: 'sensor',
  icon: 'monitoring',
  says: 'Watches production, so an incident is found in minutes.',
  unlock: 'first deploy',
  ports: [
    { name: 'alert', dir: 'out', carries: 'signal' },
    { name: 'outage minutes today', dir: 'out', carries: 'signal' },
  ],
  rent: 60,
  cuts: { detect: 0.02 },
  alerts: true,
  reports: ['health'],
  lag: 5,
  noise: 0.02,
  perUser: 30,
});
