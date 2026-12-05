import { partRow } from '../part';

/** Watches production, so an incident is found in minutes and not through churn. It cuts detect to a fiftieth. */
export const monitoring = partRow({
  kind: 'monitoring',
  role: 'sensor',
  rent: 60,
  cuts: { detect: 0.02 },
});
