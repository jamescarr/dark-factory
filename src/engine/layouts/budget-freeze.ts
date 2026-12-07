import type { Layout } from '../layout';
import { liveResponder } from './live-responder';

/**
 * `live-responder` with an `error budget` (part 9, at 99%) whose `spent` is wired to `deploy`'s
 * `hold` (part 5). While the last 30 days hold more outage minutes than 432, `deploy` starts no
 * release; once the oldest outage leaves the window it deploys again. The responder closes the
 * incidents, so the outage ends and the budget can come back. Pin traffic with `--users`.
 */
export const budgetFreeze: Layout = {
  name: 'budget-freeze',
  compared: true,
  inputs: [
    ...liveResponder.inputs,
    { type: 'place', kind: 'error budget', x: 1200, y: 80 },
    { type: 'wire', from: 9, fromPort: 'spent', to: 5, toPort: 'hold' },
  ],
};
