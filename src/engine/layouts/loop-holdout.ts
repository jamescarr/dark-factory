import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * `loop-unprotected` with holdout scenarios before `merge`: the unit tests' check can be removed by
 * a rework run, and the holdout gate, which a run never sees, still fails the change. Its failures
 * go back to the worker.
 */
export const loopHoldout: Layout = {
  name: 'loop-holdout',
  inputs: [
    ...loop.inputs.filter(input => !(input.type === 'wire' && input.from === 3 && input.fromPort === 'done')),
    { type: 'place', kind: 'holdout scenarios', x: 720, y: 120 },
    { type: 'wire', from: 3, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'failed', to: 2, toPort: 'rework' },
  ],
};
