import { OBJECTIVE } from '../error-budget';
import { partRow } from '../part';

/**
 * Keeps the month's outage allowance. It reads production's outage minutes itself, with no sensor
 * and no lag, and its `spent` output is 1 while the last 30 days have used up what its `objective`
 * allows, else 0. Wired to `deploy`'s `hold` it freezes releases until the window has room again.
 */
export const errorBudget = partRow({
  kind: 'error budget',
  role: 'controller',
  icon: 'error-budget',
  says: "Freezes deploys when the month's outage allowance is spent.",
  unlock: 'hundred subscribers',
  ports: [{ name: 'spent', dir: 'out', carries: 'signal' }],
  rent: 25,
  settings: [OBJECTIVE],
  budgets: true,
});
