import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * `loop-unprotected` with a `metrics` and a `mutation testing` beside it: the first reads the
 * suite's coverage, the second what the unit tests really catch as runs remove their check. The
 * sensors only read. The root tank is funded once more at the start, so the line has tokens for
 * all of its first 90 days; with the start alone it runs dry on day 62 and merges nothing after.
 */
export const loopUnprotectedMutation: Layout = {
  name: 'loop-unprotected-mutation',
  inputs: [
    ...loop.inputs,
    { type: 'fund', tank: 'root', amount: 5000 },
    { type: 'place', kind: 'metrics', x: 480, y: 320 },
    { type: 'place', kind: 'mutation testing', x: 720, y: 320 },
  ],
};
