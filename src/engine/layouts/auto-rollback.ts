import type { Layout } from '../layout';
import { liveResponder } from './live-responder';

/**
 * `live-responder` with a `rollback` (part 9) whose `trigger` is wired to `monitoring`'s `alert`
 * (part 7). The alert reads 1 or more as soon as an incident is found, so the rollback puts the
 * last release back the minute the incident reaches mitigate, with no hand and no tokens: the
 * responder (part 8) works the other stages. Pin traffic with `--users`.
 */
export const autoRollback: Layout = {
  name: 'auto-rollback',
  compared: true,
  inputs: [
    ...liveResponder.inputs,
    { type: 'place', kind: 'rollback', x: 1200, y: 400 },
    { type: 'wire', from: 7, fromPort: 'alert', to: 9, toPort: 'trigger' },
  ],
};
